import type { Affine, Bone, Box, Layer, Project, Role } from './types.ts';
import { parseManifest, type Manifest } from './manifest.ts';
type ZipEntry = { blob: Blob; length?: number; crc?: number; method?: number };
function requireEntry(entry: ZipEntry | undefined): ZipEntry {
  if (!entry) throw Error('Entri ZIP tidak tersedia.');
  return entry;
}
function context2d(target: HTMLCanvasElement) {
  const ctx = target.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw Error('Canvas 2D tidak tersedia.');
  return ctx;
}
import { fitSpine } from './anatomy.ts';
// Nexora Motion 2D — independent, local-only procedural rig renderer.
const MAX_ZIP = 257 * 1024 * 1024,
  MAX_ENTRY = 72 * 1024 * 1024,
  MAX_RAW = 256 * 1024 * 1024,
  MAX_SIDE = 4096,
  MAX_DECODE = 256_000_000,
  MAX_PIXELS = 48000000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const finite = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const roles = [
  'static',
  'backHair',
  'frontHair',
  'face',
  'eye',
  'mouth',
  'cloth',
  'body',
  'headwear',
  'arm',
  'ear',
  'ribbon',
  'earring',
  'necklace',
  'ornament',
] as const;
export function classify(name: string): Role {
  const n = String(name).toLowerCase().replace(/[_-]/g, ' ');
  if (/ear ?ring|\banting|giwang|piercing/.test(n)) return 'earring';
  if (/necklace|pendant|choker|kalung|liontin/.test(n)) return 'necklace';
  if (/ribbon|\bpita\b|bowtie|\bbow\b|grosgrain/.test(n)) return 'ribbon';
  if (/headwear|\bhat\b|head accessory|headband|topi|mahkota|crown|bando/.test(n)) return 'headwear';
  if (/accessor|aksesor|ornamen|hair ?clip|jepit|tassel|charm|brosch|brooch|rumbai/.test(n))
    return 'ornament';
  if (/\b(ears?|telinga|kuping)\b/.test(n)) return 'ear';
  if (
    /handwear|\bhands?\b|\b(?:upper|lower|fore)?arms?\b|glove|wrist|sleeve|shoulder|lengan|tangan|bahu|siku/.test(
      n,
    )
  )
    return 'arm';
  if (/back\s*hair|rear\s*hair|rambut belakang/.test(n)) return 'backHair';
  if (/hair|髪|bangs|braid|rambut/.test(n)) return 'frontHair';
  if (/eyebrow|brow|alis/.test(n)) return 'static';
  if (/eye|iris|瞳|目|irides|pupil|lash|sclera|kelopak|mata/.test(n)) return 'eye';
  if (/mouth|lip|mulut/.test(n)) return 'mouth';
  if (/face|wajah|顔/.test(n)) return 'face';
  if (
    /topwear|bottomwear|skirt|jacket|dress|cloth|coat|pakaian|rok|shirt|blouse|cape|scarf|mantle|jubah|gaun|gamis|selendang|syal|mantel|kemeja|jaket/.test(
      n,
    )
  )
    return 'cloth';
  if (/body|neck|leg|foot|skin|tubuh|leher|torso|kaki/.test(n)) return 'body';
  return 'static';
}
// A generic PSD child may inherit a structural role from its closest
// folder. Never turn unknown details into eyes, limbs or physics chains.
export function layerRole(name: string, path: unknown) {
  const direct = classify(name);
  if (
    direct !== 'static' ||
    !Array.isArray(path) ||
    !/^(?:layer|shape|copy|salinan|lapisan|[0-9])(?:[ _.-]*[0-9]+)*$/i.test(name.trim())
  )
    return direct;
  for (let i = path.length - 1; i >= 0; i--) {
    if (typeof path[i] !== 'string') continue;
    const role = classify(path[i]);
    if (role === 'body' || role === 'face') return role;
    if (role !== 'static' || /backdrop|background|latar|^bg$/i.test(path[i])) break;
  }
  return direct;
}
export function blinkAt(t: number, seconds = 5, speed = 1, interval = 5) {
  const cycles = Math.max(1, Math.round(seconds / interval));
  const dt = ((((((t * cycles - 0.54 + 0.5) % 1) + 1) % 1) - 0.5) * seconds) / cycles;
  const x = clamp((Math.abs(dt) * speed - 0.018) / (dt < 0 ? 0.092 : 0.155), 0, 1);
  return x * x * (3 - 2 * x);
}
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i >>> 0;
});
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = (c >>> 8) ^ crcTable[(c ^ bytes[i]) & 255];
  return (c ^ 0xffffffff) >>> 0;
}
async function inflateBounded(blob: Blob, size: number) {
  if (typeof DecompressionStream !== 'function') throw Error('Browser tidak mendukung dekompresi ZIP.');
  const reader = blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const result = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > size) throw Error('Ukuran ZIP tidak valid.');
      result.set(value, offset);
      offset += value.length;
    }
    if (offset !== size) throw Error('ZIP terpotong.');
    return result;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
// Index slices, not decoded entries. Only the current PNG is materialized by loadProject.
async function indexZip(file: Blob) {
  if (file.size > MAX_ZIP) throw Error('ZIP maksimal 257 MiB.');
  const tail = new DataView(await file.slice(-65557).arrayBuffer());
  let end = tail.byteLength - 22;
  while (
    end >= 0 &&
    (tail.getUint32(end, true) !== 0x06054b50 ||
      end + 22 + tail.getUint16(end + 20, true) !== tail.byteLength)
  )
    end--;
  if (end < 0 || tail.getUint32(end + 4, true) !== 0) throw Error('ZIP tidak valid atau multi-volume.');
  const count = tail.getUint16(end + 10, true),
    size = tail.getUint32(end + 12, true),
    dir = tail.getUint32(end + 16, true);
  if (
    !count ||
    count > 512 ||
    count !== tail.getUint16(end + 8, true) ||
    size > 1024 * 1024 ||
    dir + size !== file.size - tail.byteLength + end
  )
    throw Error('Direktori ZIP tidak valid.');
  const v = new DataView(await file.slice(dir, dir + size).arrayBuffer());
  const entries = new Map<string, ZipEntry>();
  let p = 0,
    total = 0;
  for (let i = 0; i < count; i++) {
    const u16 = (n: number) => v.getUint16(p + n, true),
      u32 = (n: number) => v.getUint32(p + n, true);
    if (p + 46 > size || u32(0) !== 0x02014b50) throw Error('Direktori ZIP rusak.');
    const flags = u16(8),
      method = u16(10),
      crc = u32(16),
      packed = u32(20),
      length = u32(24),
      nl = u16(28),
      next = p + 46 + nl + u16(30) + u16(32),
      local = u32(42);
    if (next > size) throw Error('Metadata ZIP rusak.');
    const name = new TextDecoder().decode(new Uint8Array(v.buffer, p + 46, nl));
    p = next;
    if (!/\.(png|json)$/i.test(name)) continue;
    if (
      flags & 1 ||
      ![0, 8].includes(method) ||
      (!method && length !== packed) ||
      length > MAX_ENTRY ||
      (total += length) > MAX_RAW ||
      entries.has(name) ||
      local + 30 > dir ||
      (/(^|\/)manifest\.json$/i.test(name) && length > 4 * 1024 * 1024)
    )
      throw Error('Entri ZIP tidak didukung atau melebihi batas.');
    const header = new DataView(await file.slice(local, local + 30).arrayBuffer());
    const start = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
    if (
      header.getUint32(0, true) !== 0x04034b50 ||
      header.getUint16(8, true) !== method ||
      start + packed > dir
    )
      throw Error('Data ZIP rusak.');
    entries.set(name, { blob: file.slice(start, start + packed, 'image/png'), length, crc, method });
  }
  if (p !== size) throw Error('Direktori ZIP rusak.');
  return entries;
}
async function readEntry(entry: ZipEntry, name: string) {
  const bytes = entry.method
    ? await inflateBounded(entry.blob, entry.length ?? 0)
    : new Uint8Array(await entry.blob.arrayBuffer());
  if (entry.crc !== undefined && crc32(bytes) !== entry.crc) throw Error('Checksum ZIP gagal: ' + name);
  return bytes;
}
export async function unzip(file: Blob) {
  const result = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const [name, e] of await indexZip(file)) result.set(name, await readEntry(e, name));
  return result;
}

// Scan bounded strips so a 4K transparent margin never needs a second full RGBA canvas.
function scan(ctx: CanvasRenderingContext2D, image: ImageBitmap, sx: number, sy: number, w: number, h: number, alpha?: Uint8Array, target?: CanvasRenderingContext2D) {
  const strip = ctx.canvas;
  if (strip.width !== w) strip.width = w;
  strip.height = Math.min(128, h);
  let left = w,
    right = -1,
    top = h,
    bottom = -1;
  for (let row = 0; row < h; row += strip.height) {
    const rows = Math.min(strip.height, h - row);
    ctx.clearRect(0, 0, w, rows);
    ctx.drawImage(image, sx, sy + row, w, rows, 0, 0, w, rows);
    const tile = ctx.getImageData(0, 0, w, rows),
      px = tile.data;
    if (alpha && target) {
      // Copy pixels, so deferred canvas commands cannot retain the entire source bitmap.
      target.putImageData(tile, 0, row);
      for (let i = 3, j = row * w; i < px.length; i += 4) alpha[j++] = px[i];
      continue;
    }
    for (let y = 0; y < rows; y++) {
      const offset = y * w * 4 + 3;
      let x = 0;
      while (x < w && !px[offset + x * 4]) x++;
      if (x === w) continue;
      left = Math.min(left, x);
      x = w - 1;
      while (!px[offset + x * 4]) x--;
      right = Math.max(right, x);
      top = Math.min(top, row + y);
      bottom = row + y;
    }
  }
  return right < left ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}
function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
export function union(boxes: Box[]) {
  if (!boxes.length) return null;
  let x = Infinity,
    y = Infinity,
    r = -Infinity,
    b = -Infinity;
  for (const a of boxes) {
    x = Math.min(x, a.x);
    y = Math.min(y, a.y);
    r = Math.max(r, a.x + a.w);
    b = Math.max(b, a.y + a.h);
  }
  return { x, y, w: r - x, h: b - y };
}
export async function loadProject(file: File | File[], signal?: AbortSignal): Promise<Project> {
  const entries = Array.isArray(file) ? new Map<string, ZipEntry>() : await indexZip(file);
  if (Array.isArray(file)) {
    if (!file.length || file.length > 96 || file.reduce((n, f) => n + f.size, 0) > MAX_ZIP)
      throw Error('Pilih maksimal 96 PNG (total 257 MiB).');
    for (const f of file) {
      if (!/\.png$/i.test(f.name) || f.size > MAX_ENTRY || entries.has(f.name))
        throw Error('Nama PNG harus unik dan tiap file maksimal 72 MiB.');
      entries.set(f.name, { blob: f });
    }
  }
  const manifests = [...entries.keys()].filter((k) => /(^|\/)manifest\.json$/i.test(k));
  if (manifests.length > 1) throw Error('ZIP harus berisi maksimal satu manifest.json.');
  const key = manifests[0],
    prefix = key ? key.slice(0, key.lastIndexOf('/') + 1) : '';
  let m: Manifest;
  if (key) m = parseManifest(JSON.parse(new TextDecoder().decode(await readEntry(requireEntry(entries.get(key)), key))));
  else {
    const pngs = [...entries.keys()]
      .filter((k) => /\.png$/i.test(k) && !k.startsWith('__MACOSX/'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    if (!pngs.length) throw Error('Tidak ada layer PNG.');
    const dims = async (k: string) => {
      const e = requireEntry(entries.get(k));
      const r = e.method ? await readEntry(e, k) : new Uint8Array(await e.blob.slice(0, 24).arrayBuffer());
      if (r.length < 24) throw Error('Header PNG rusak.');
      const d = new DataView(r.buffer, r.byteOffset, r.byteLength);
      return [d.getUint32(16), d.getUint32(20)];
    };
    const [width, height] = await dims(pngs[0]);
    for (const k of pngs.slice(1)) {
      const [x, y] = await dims(k);
      if (x !== width || y !== height)
        throw Error(
          'PNG tanpa manifest harus memakai ukuran kanvas yang sama. Untuk hasil crop, pakai ZIP PSD to ZIP.',
        );
    }
    m = {
      width,
      height,
      stacking: 'bottom-to-top',
      layers: pngs.map((k) => ({
        file: k,
        name: k
          .split('/')
          .at(-1)?.replace(/\.png$/i, '') || k,
      })),
    };
  }
  const w = m?.width,
    h = m?.height;
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > MAX_SIDE ||
    h > MAX_SIDE ||
    !Array.isArray(m.layers) ||
    m.layers.length > 96
  )
    throw Error('Canvas maksimal 4096 × 4096, 96 layer.');
  if (!['bottom-to-top', 'top-to-bottom'].includes(m.stacking))
    throw Error('Urutan layer manifest tidak diketahui.');
  let pixels = 0,
    decoded = 0;
  let processedBytes = 0;
  async function decodeLayer(entry: ZipEntry, name: string) {
    const raw =
      entry.crc === undefined
        ? new Uint8Array(await entry.blob.slice(0, 24).arrayBuffer())
        : await readEntry(entry, name);
    const d = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    if (
      raw.length < 24 ||
      d.getUint32(0) !== 0x89504e47 ||
      d.getUint32(4) !== 0x0d0a1a0a ||
      d.getUint32(12) !== 0x49484452
    )
      throw Error('PNG tidak valid: ' + name);
    const iw = d.getUint32(16),
      ih = d.getUint32(20);
    if (!iw || !ih || iw > MAX_SIDE || ih > MAX_SIDE || (decoded += iw * ih) > MAX_DECODE)
      throw Error('Maksimal 4096 px per sisi dan 256 juta piksel total sebelum crop.');
    return createImageBitmap(entry.method ? new Blob([raw], { type: 'image/png' }) : entry.blob);
  }
  const layers: Layer[] = [];
  const c = canvas(1, 1);
  const context = context2d(c);
  for (const layer of m.layers) {
    signal?.throwIfAborted();
    if (!layer || typeof layer.file !== 'string') throw Error('Metadata layer tidak valid.');
    const visible = !(layer.visible === false || layer.hidden || layer.effectiveHidden);
    const entry = entries.get(prefix + layer.file) || entries.get(layer.file);
    if (!entry) throw Error('PNG tidak ditemukan: ' + layer.file);
    if ((processedBytes += entry.length ?? entry.blob.size) > MAX_RAW)
      throw Error('Total data layer melebihi 256 MiB.');
    const bmp = await decodeLayer(entry, layer.file);
    try {
      signal?.throwIfAborted();
      const trimmed = (layer.exportMode ?? m.exportMode) === 'trimmed';
      const full = !trimmed && bmp.width === w && bmp.height === h;
      const ox = full ? 0 : Math.round(finite(layer.x, finite(layer.left))),
        oy = full ? 0 : Math.round(finite(layer.y, finite(layer.top)));
      const x = Math.max(0, ox),
        y = Math.max(0, oy);
      // Trimmed PSD layers can extend beyond the document. Clip before alpha analysis.
      const cw = Math.min(w, ox + bmp.width) - x,
        ch = Math.min(h, oy + bmp.height) - y;
      if (cw <= 0 || ch <= 0) continue;
      const a = scan(context, bmp, x - ox, y - oy, cw, ch);
      if (!a) continue;
      if ((pixels += a.w * a.h) > MAX_PIXELS)
        throw Error('Area tekstur layer melebihi 48 juta piksel. Kurangi layer.');
      const crop = canvas(a.w, a.h);
      const sx = x - ox + a.x,
        sy = y - oy + a.y;
      const alpha = new Uint8Array(a.w * a.h);
      scan(context, bmp, sx, sy, a.w, a.h, alpha, context2d(crop));
      layers.push({
        id: 0,
        alpha,
        visible,
        name: String(layer.name || layer.file),
        role: layerRole(String(layer.name || layer.file), layer.groupPath),
        box: { x: x + a.x, y: y + a.y, w: a.w, h: a.h },
        image: crop,
        opacity: clamp(finite(layer.opacity, 255) / 255, 0, 1),
      });
    } finally {
      bmp.close();
    }
  }
  c.width = c.height = 1;
  if (m.stacking === 'top-to-bottom') layers.reverse();
  if (!layers.length) throw Error('Tidak ada layer terlihat.');
  if (layers.length === 1 && layers[0].role === 'static') layers[0].role = 'body';
  layers.forEach((l, id) => (l.id = id));
  return { w, h, layers, manifest: !!key };
}
// Exact periodic steady-state solution of x'' + 2*zeta*omega*x' + omega^2*x = omega^2*target.
// No frame-dependent integration or startup transient; phase 0 and 1 match.
export function springResponse(phase: number, seconds: number, frequency: number, damping: number, harmonic = 1, offset = 0) {
  const omega = 2 * Math.PI * Math.max(0.01, frequency),
    drive = (2 * Math.PI * harmonic) / Math.max(0.1, seconds);
  const a = omega * omega - drive * drive,
    b = 2 * Math.max(0.01, damping) * omega * drive;
  const gain = (omega * omega) / Math.hypot(a, b),
    lag = Math.atan2(b, a);
  return gain * Math.sin(phase * harmonic + offset - lag);
}
// Affine matrices [a,b,c,d,tx,ty], parent-first forward kinematics.
export function multiplyAffine(a: Affine, b: Affine): Affine {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}
export function detectJoints(body: Box, face: Box, layers: Layer[] = []) {
  const find = (re: RegExp) =>
    union(
      layers.filter((l) => l.visible !== false && l.role !== 'static' && re.test(l.name)).map((l) => l.box),
    );
  const n = find(/neck|leher/i),
    top = find(/topwear|torso|shirt|jacket|dada/i),
    bottom = find(/bottomwear|skirt|hips|pinggul/i);
  const end = body.y + body.h,
    gap = Math.max(body.h * 0.005, 0.01);
  const neck = clamp(n ? n.y + n.h * 0.35 : face.y + face.h * 0.5, body.y + gap, end - 3 * gap);
  const hip = clamp(
    bottom ? bottom.y + bottom.h * 0.25 : neck + (end - neck) * 0.55,
    neck + 2 * gap,
    end - gap,
  );
  const chest = clamp(top ? top.y + top.h * 0.35 : neck + (hip - neck) * 0.42, neck + gap, hip - gap);
  return fitSpine(body, face, layers, { neck, hip, chest, x: n ? n.x + n.w / 2 : face.x });
}
export function expressionPose(name: string, phase: number) {
  const pulse = 0.5 + 0.5 * Math.sin(phase);
  return name === 'happy'
    ? { mouth: 0.12 + 0.1 * pulse, brow: -0.06, eye: 0.86 }
    : name === 'surprised'
      ? { mouth: 0.38, brow: -0.15, eye: 1 }
      : name === 'sleepy'
        ? { mouth: 0, brow: 0.04, eye: 0.52 }
        : { mouth: 0, brow: 0, eye: 1 };
}
export function hairChain(phase: number, seconds: number, wind: number) {
  let angle = 0;
  return Array.from({ length: 5 }, (_, i) => {
    angle += 0.055 * wind * springResponse(phase, seconds, 1.8 - i * 0.23, 0.72 - i * 0.045, 2, -i * 0.35);
    return angle;
  });
}
export function buildRig(body: Box, face: Box, layers: Layer[] = [], joints = detectJoints(body, face, layers)): Bone[] {
  const bottom = body.y + body.h,
    { neck, hip, chest, x, chestX, hipX } = joints;
  return [
    { name: 'root', parent: -1, x: hipX, y: bottom },
    { name: 'hips', parent: 0, x: hipX, y: hip },
    { name: 'chest', parent: 1, x: chestX, y: chest },
    { name: 'neck', parent: 2, x, y: neck },
    { name: 'head', parent: 3, x: face.x, y: face.y },
  ];
}
// Phase modulation keeps breathing periodic with a shorter inhale and a
// longer release. Chest, shoulders and neck share the same breath clock.
export function breathing(phase: number) {
  const cycle = 2 * phase - 0.65 + 0.16 * Math.sin(phase - 0.32);
  return Math.sin(cycle + 0.19 * Math.sin(cycle)) * (0.92 + 0.08 * Math.cos(phase + 0.4));
}
export function poseRig(rig: Bone[], phase: number, motion: number, head = motion, breath = motion, nod = false) {
  // The pelvis leads the weight transfer. Roll back through the ribs,
  // then stabilise the gaze with a delayed counter-rotation at the neck.
  const weight = phase + 0.17 * Math.sin(2 * phase - 0.24);
  const transfer = Math.sin(weight);
  const settle = Math.sin(weight - 0.38);
  const lift = breathing(phase);
  const roll = 0.011 * transfer * motion;
  const ribs = 0.013 * settle * motion + 0.002 * lift * breath;
  const angles = [
    0,
    roll,
    ribs - roll * 0.65,
    -0.68 * (0.35 * roll + ribs) - 0.0015 * breathing(phase - 0.16) * breath,
    (0.016 * Math.sin(weight - 0.91) + 0.003 * Math.sin(phase * 2 + 0.21)) * head,
  ];
  const height = Math.max(1, rig[0].y - rig[4].y);
  const world: Affine[] = [];
  // Parent indices may be reordered by the editor. Rig validation rejects cycles.
  function solve(i: number): Affine {
    if (world[i]) return world[i];
    const b = rig[i],
      a = angles[i] ?? 0.038 * Math.sin(phase * 2 - i * 0.63) * motion;
    const co = Math.cos(a),
      si = Math.sin(a);
    const dx =
      i === 1
        ? height * 0.005 * transfer * motion
        : i === 2
          ? height * 0.0014 * (settle - transfer) * motion
          : 0;
    let dy = 0;
    if (i === 1) dy = height * 0.0016 * (transfer * transfer - 0.5) * motion;
    if (i === 2) dy = -height * 0.0032 * breath * lift;
    if (i === 3) dy = height * 0.00085 * breath * breathing(phase - 0.18);
    if (i === 4 && nod) dy = height * 0.012 * Math.sin(phase * 2 - 0.45);
    const local: Affine = [co, si || 0, -si || 0, co, b.x * (1 - co) + b.y * si + dx, b.y * (1 - co) - b.x * si + dy];
    return (world[i] = b.parent < 0 ? local : multiplyAffine(solve(b.parent), local));
  }
  return rig.map((_, i) => solve(i));
}
export function headTurnAt(t: number, strength = 1) {
  const q = ((t % 1) + 1) % 1,
    p = q * 2 * Math.PI,
    s = clamp(finite(strength), 0, 2);
  return [s * 0.068 * Math.sin(p - 0.5), s * 0.036 * (0.78 * Math.sin(p + 0.9) + 0.22 * Math.sin(2 * p))];
}
export { roles };
