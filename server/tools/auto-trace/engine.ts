export type TracePayload={image:string}&ReturnType<typeof normalizeTraceOptions>;
export type RequestOptions={signal?:AbortSignal;timeoutMs?:number};
type ProviderResponse={result?:unknown;error?:unknown;message?:unknown};
function valueField(value:unknown,key:'result'|'error'|'message'|'status'|'code'|'name'):unknown{
 if(value===null||(typeof value!=='object'&&typeof value!=='function'))return undefined;
 return key in value?Reflect.get(value,key):undefined;
}
function providerResponse(value:unknown):ProviderResponse{
 return {result:valueField(value,'result'),error:valueField(value,'error'),message:valueField(value,'message')};
}

const VECTOR_INK_TRACE_URL = "https://us-central1-vector-ink.cloudfunctions.net/traceImageController";
// One provider attempt, including the response body; below api/audit.js maxDuration (180s).
const COLOR_TIMEOUT_MS = 90_000;
import { DOMParser } from "@xmldom/xmldom";

const MAX_BASE64_CHARS = 3_250_000;
const MAX_SVG_CHARS = 3_800_000;

const TRACE_DEFAULTS = Object.freeze({
  speckleSize: 14,
  colorPrecision: 6,
  cornerThreshold: 60,
  segmentLength: 5,
  spliceThreshold: 45,
  maxIterations: 6,
  pathPrecision: 8
});

function clampNumber(value:unknown, fallback:number, min:number, max:number, integer = true) {
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const limited = Math.max(min, Math.min(max, number));
  return integer ? Math.round(limited) : limited;
}

function normalizeTraceOptions(value:unknown) {
  const source = value && typeof value === "object" ? value as Record<string,unknown> : {};
  return {
    speckleSize: clampNumber(source.speckleSize, TRACE_DEFAULTS.speckleSize, 0, 100),
    colorPrecision: clampNumber(source.colorPrecision, TRACE_DEFAULTS.colorPrecision, 1, 20),
    cornerThreshold: clampNumber(source.cornerThreshold, TRACE_DEFAULTS.cornerThreshold, 0, 180),
    segmentLength: clampNumber(source.segmentLength, TRACE_DEFAULTS.segmentLength, 1, 100),
    spliceThreshold: clampNumber(source.spliceThreshold, TRACE_DEFAULTS.spliceThreshold, 0, 180),
    maxIterations: clampNumber(source.maxIterations, TRACE_DEFAULTS.maxIterations, 1, 20),
    pathPrecision: clampNumber(source.pathPrecision, TRACE_DEFAULTS.pathPrecision, 1, 20)
  };
}

function isColorProviderEnabled(env = process.env) {
  const raw = String(env.AUTO_TRACE_COLOR_PROVIDER_ENABLED ?? "true").trim().toLowerCase();
  return !["0", "false", "off", "no"].includes(raw);
}

function detectImageMime(value:unknown) {
  try {
    const prefix = Buffer.from(String(value || "").slice(0, 64), "base64");
    if (prefix.length >= 8
      && prefix[0] === 0x89 && prefix[1] === 0x50 && prefix[2] === 0x4e && prefix[3] === 0x47
      && prefix[4] === 0x0d && prefix[5] === 0x0a && prefix[6] === 0x1a && prefix[7] === 0x0a) return "image/png";
    if (prefix.length >= 3 && prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff) return "image/jpeg";
    if (prefix.length >= 12
      && prefix.toString("ascii", 0, 4) === "RIFF"
      && prefix.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  } catch {}
  return "";
}

function validateBase64Image(value:unknown): {ok:true;mime:string}|{ok:false;code:string;message:string} {
  if (typeof value !== "string" || !value.length) return { ok: false, code: "EMPTY_IMAGE", message: "Gambar belum dikirim." };
  if (value.length > MAX_BASE64_CHARS) return { ok: false, code: "PAYLOAD_TOO_LARGE", message: "Gambar terlalu besar. Kecilkan resolusi lalu coba lagi." };
  if (/^data:/i.test(value)) return { ok: false, code: "INVALID_IMAGE", message: "Kirim Base64 tanpa data URL prefix." };
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 === 1) {
    return { ok: false, code: "INVALID_IMAGE", message: "Base64 gambar tidak valid." };
  }
  const mime = detectImageMime(value);
  if (!mime) return { ok: false, code: "UNSUPPORTED_IMAGE", message: "Hanya PNG, JPG, atau WEBP yang didukung." };
  return { ok: true, mime };
}

function validateProviderSvg(value:unknown): value is string {
  if (typeof value !== "string" || !value.trim() || value.length > MAX_SVG_CHARS) return false;
  // Validate XML without reserializing it: A → B must retain the provider bytes.
  if (/<!DOCTYPE|<!ENTITY|<script\b|<foreignObject\b|javascript:/i.test(value)) return false;
  let invalid = false;
  try {
    const doc = new DOMParser({onError() { invalid = true; }}).parseFromString(value, "image/svg+xml");
    return !invalid && doc?.documentElement?.localName === "svg" &&
      (!doc.documentElement.namespaceURI || doc.documentElement.namespaceURI === "http://www.w3.org/2000/svg");
  } catch { return false; }
}

function safeProviderMessage(value:unknown, fallback:string) {
  return String(typeof value === "string" ? value : fallback)
    .replace(/https?:\/\/[^\s<>]+/gi, "[URL]")
    .replace(/(?:bearer\s+|(?:token|key|authorization)[=:]\s*)[^\s,;]+/gi, "[redacted]")
    .replace(/[A-Za-z0-9+/=_-]{64,}/g, "[data]")
    .replace(/<[^>]*>|[\x00-\x1f\x7f]/g, " ").slice(0, 200);
}
function providerFailure(status:number, message:string, code = "PROVIDER_UNAVAILABLE", providerStatus?:number) {
  return Object.assign(new Error(message), {status, providerCode: code, providerStatus});
}

async function readProviderJson(response:Response):Promise<unknown> {
  // Bound wire bytes too (JSON escaping can exceed the SVG character count).
  if (!response.body?.getReader) return response.json();
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 8_000_000) {
        await reader.cancel();
        throw providerFailure(502, "Respons Vector Ink terlalu besar.", "PROVIDER_RESPONSE_TOO_LARGE");
      }
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally { reader.releaseLock(); }
}

async function providerRequest(payload:TracePayload, {signal, timeoutMs = COLOR_TIMEOUT_MS}:RequestOptions = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort(); else signal?.addEventListener("abort", abort, {once: true});
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
    const response = await fetch(VECTOR_INK_TRACE_URL, {
      method: "POST",
      headers: {"Accept": "application/json", "Content-Type": "application/json"},
      body: JSON.stringify({data: payload}),
      signal: controller.signal
    });
    let data:ProviderResponse;
    try { data = providerResponse(await readProviderJson(response)); }
    catch (error) {
      if (controller.signal.aborted || valueField(error,'status')) throw error;
      if (!response.ok) data = {};
      else throw providerFailure(502, "Vector Ink mengembalikan respons non-JSON.", "PROVIDER_INVALID_RESPONSE", response.status);
    }
    if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
    if (!response.ok || data?.error) {
      const code = String(valueField(data.error,'status') || valueField(data.error,'code') || "").toUpperCase();
      const denied = [401, 403].includes(response.status) || /UNAUTHENTICATED|PERMISSION_DENIED|FORBIDDEN/.test(code);
      const status = denied ? 503 : response.status === 429 ? 429 : response.status === 400 ? 422 : 502;
      const detail = safeProviderMessage(valueField(data.error,'message') || data.message, "Provider gagal memproses gambar.");
      throw providerFailure(status, "Vector Ink: " + detail,
        denied ? "PROVIDER_AUTH_REJECTED" : response.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_REJECTED", response.status);
    }
    if (!validateProviderSvg(data?.result)) {
      throw providerFailure(502, "Vector Ink mengembalikan SVG yang tidak valid.", "PROVIDER_INVALID_SVG", response.status);
    }
    return data.result;
  } catch (error) {
    if (signal?.aborted) throw providerFailure(499, "Permintaan dibatalkan. Pemrosesan provider mungkin sudah berjalan.", "REQUEST_CANCELLED");
    if (timedOut || valueField(error,'name') === "AbortError") throw providerFailure(504,
      "Vector Ink melewati batas waktu. Provider mungkin masih memproses; ulangi hanya bila Anda ingin mengirim permintaan baru.", "PROVIDER_TIMEOUT");
    if (valueField(error,'status')) throw error;
    throw providerFailure(502, "Koneksi server Lunar ke Vector Ink gagal. Tidak ada engine pengganti yang dijalankan.", "PROVIDER_NETWORK_ERROR");
  } finally {
    clearTimeout(timer); signal?.removeEventListener("abort", abort);
  }
}

export { VECTOR_INK_TRACE_URL, COLOR_TIMEOUT_MS, TRACE_DEFAULTS, MAX_SVG_CHARS, normalizeTraceOptions, isColorProviderEnabled, detectImageMime, validateBase64Image, validateProviderSvg, providerRequest };