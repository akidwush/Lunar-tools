export const MAX_SOURCE = 5 * 1024 * 1024;
export const MAX_ARCHIVE = 8 * 1024 * 1024;
const iterations = 600_000;
const encoder = new TextEncoder();
const metadata = { version: 2, algorithm: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iterations } as const;
const payloadId = 'nexora-encrypted-payload';

type V2Header = typeof metadata & { salt: string; iv: string };
type V2 = V2Header & { data: string };

const binary = (value: Uint8Array) => {
  let result = '';
  for (let i = 0; i < value.length; i += 16_384)
    result += String.fromCharCode(...value.subarray(i, i + 16_384));
  return btoa(result);
};

function readBinary(value: unknown, min: number, max = min) {
  const invalid = 'Payload atau panjang bidang enkripsi tidak valid.';
  if (typeof value !== 'string' || value.length > Math.ceil(max / 3) * 4 ||
      value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw Error(invalid);
  const decoded = Uint8Array.from(atob(value), char => char.charCodeAt(0));
  if (decoded.length < min || decoded.length > max || binary(decoded) !== value) throw Error(invalid);
  return decoded;
}

function readArchive(input: string) {
  if (encoder.encode(input).byteLength > MAX_ARCHIVE) throw Error('Arsip terenkripsi maksimal 8 MiB.');
  const trimmed = input.trim();
  let json = trimmed;
  if (!trimmed.startsWith('{')) {
    const current = /<script\s+id="nexora-encrypted-payload"\s+type="application\/json">([^<]+)<\/script>/.exec(trimmed);
    const legacy = current ? null : /var P=(\{[^{}\r\n]+\});function b64/.exec(trimmed);
    const match = current ?? legacy;
    if (!match) throw Error('Payload Nexora tidak ditemukan.');
    json = match[1];
  }
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw Error('JSON terenkripsi tidak valid.'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Payload terenkripsi tidak valid.');
  const record: Record<string, unknown> = Object.fromEntries(Object.entries(raw));
  const legacy = !Object.hasOwn(record, 'version');
  const keys = legacy ? ['salt', 'iv', 'data'] : [...Object.keys(metadata), 'salt', 'iv', 'data'];
  if (Object.keys(record).length !== keys.length || keys.some(key => !Object.hasOwn(record, key)) ||
      (!legacy && Object.entries(metadata).some(([key, value]) => record[key] !== value)))
    throw Error('Versi atau parameter arsip tidak didukung.');
  const salt = readBinary(record.salt, 16), iv = readBinary(record.iv, 12);
  const data = readBinary(record.data, 16, MAX_SOURCE + 16);
  const header = legacy ? undefined : { ...metadata, salt: binary(salt), iv: binary(iv) };
  return { salt, iv, data, header };
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, legacy: boolean, usage: 'encrypt' | 'decrypt') {
  if (!password.length || password.length > 1024) throw Error('Masukkan passphrase hingga 1024 karakter.');
  if (!globalThis.crypto?.subtle) throw Error('Web Crypto memerlukan browser modern dan koneksi HTTPS.');
  const secret = encoder.encode(password);
  try {
    const material = await crypto.subtle.importKey('raw', secret, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      {name:'PBKDF2', salt, hash:'SHA-256', iterations:legacy ? 180_000 : iterations},
      material, {name:'AES-GCM', length:256}, false, [usage],
    );
  } finally {
    secret.fill(0);
  }
}

const associated = (header: V2Header) => encoder.encode(JSON.stringify(header));

async function encrypt(source: string, password: string): Promise<V2> {
  if (!globalThis.crypto?.subtle) throw Error('Web Crypto memerlukan browser modern dan koneksi HTTPS.');
  if (!source.trim()) throw Error('Masukkan source HTML.');
  if ([...password].length < 12) throw Error('Gunakan passphrase minimal 12 karakter.');
  const plain = encoder.encode(source);
  try {
    if (plain.length > MAX_SOURCE) throw Error('Source HTML maksimal 5 MiB dalam UTF-8.');
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const header = { ...metadata, salt: binary(salt), iv: binary(iv) };
    const key = await deriveKey(password, salt, false, 'encrypt');
    const result = await crypto.subtle.encrypt({name:'AES-GCM', iv, tagLength:128, additionalData:associated(header)}, key, plain);
    return { ...header, data: binary(new Uint8Array(result)) };
  } finally {
    plain.fill(0);
  }
}

export async function decryptArchive(input: string, password: string) {
  const { salt, iv, data, header } = readArchive(input);
  const key = await deriveKey(password, salt, !header, 'decrypt');
  let plain: Uint8Array | undefined;
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({
      name:'AES-GCM', iv, tagLength:128, ...(header ? { additionalData: associated(header) } : {}),
    }, key, data));
    return new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(plain);
  } catch {
    throw Error('Passphrase salah atau autentikasi arsip gagal.');
  } finally {
    plain?.fill(0);
  }
}

export async function encryptArchive(source: string, password: string) {
  const payload = await encrypt(source, password);
  return '<!doctype html>\n<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'">' +
    '<title>Arsip HTML terenkripsi</title></head><body><h1>Arsip HTML terenkripsi</h1><p>Impor file ini ke Web Enkripsi V2 untuk dekripsi.</p>' +
    '<script id="' + payloadId + '" type="application/json">' + JSON.stringify(payload) + '</script></body></html>';
}
