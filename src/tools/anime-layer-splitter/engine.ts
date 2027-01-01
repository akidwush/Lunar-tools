type Bytes = Uint8Array<ArrayBuffer>;
type Pixels = Uint8ClampedArray<ArrayBuffer>;
type Depth = 8 | 16;
type Entry = { name: string; blob: Blob; crc: number };
type Channel = { id: number; len: number; data?: Bytes; offset?: number };
type RecordStatus = 'SUCCESS' | 'FAILED' | 'SKIPPED';
type LayerFailure = { index: number; name: string; message: string; channel?: number; byteOffset?: number };
type Layer = {
  index: number;
  name: string;
  top: number;
  left: number;
  width: number;
  height: number;
  blend: string;
  opacity: number;
  clipping: number;
  hidden: boolean;
  hasMask: boolean;
  maskStatus: string;
  mask: ReturnType<typeof readRasterMask>;
  group: number;
  pixel: boolean;
  ch: Channel[];
  groupPath: string[];
  effectiveHidden: boolean;
  problem?: string;
};
export type Metadata = ReturnType<typeof layerMetadata>;
export type Options = { preview: boolean; indices: number[]; full: boolean; fallback?: boolean; snapshot?: boolean };
export type Update =
  | { type: 'info'; width: number; height: number; depth: Depth; layers: Metadata[] }
  | { type: 'thumbnail'; index: number; blob: Blob }
  | { type: 'snapshot'; bytes: ArrayBuffer }
  | { type: 'layer-error'; failure: LayerFailure }
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; blob?: Blob }
  | { type: 'error'; message: string };
const MAX_FILE = 64 * 1024 * 1024,
  MAX_PIXELS = 48 * 1024 * 1024,
  MAX_DIM = 4096,
  MAX_LAYERS = 100;
function reader(input: Bytes | ArrayBuffer) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input),
    d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 0;
  function take(n: number) {
    if (!Number.isSafeInteger(n) || n < 0 || p + n > b.length) throw Error('PSD terpotong atau tidak valid.');
    const s = p;
    p += n;
    return s;
  }
  return {
    b,
    get pos() {
      return p;
    },
    seek(n: number) {
      if (n < p || n > b.length) throw Error('Panjang blok PSD tidak valid.');
      p = n;
    },
    u8() {
      return d.getUint8(take(1));
    },
    u16() {
      return d.getUint16(take(2));
    },
    i16() {
      return d.getInt16(take(2));
    },
    u32() {
      return d.getUint32(take(4));
    },
    i32() {
      return d.getInt32(take(4));
    },
    bytes(n: number) {
      const s = take(n);
      return b.subarray(s, s + n);
    },
    str(n: number) {
      return String.fromCharCode(...this.bytes(n));
    },
    skip(n: number) {
      take(n);
    },
  };
}
function readICC(resources: Bytes) {
  const r = reader(resources);
  while (r.b.length - r.pos >= 12) {
    const signature = r.str(4),
      id = r.u16();
    if (signature !== '8BIM') break; // Unknown resource formats are outside the raster parser.
    const nameLength = r.u8();
    r.skip(nameLength + ((nameLength + 1) % 2));
    const size = r.u32(),
      data = r.bytes(size);
    if (size % 2) r.skip(1);
    if (id !== 1039) continue;
    if (
      size < 128 ||
      size > 1024 * 1024 ||
      new DataView(data.buffer, data.byteOffset, size).getUint32(0) !== size ||
      new TextDecoder().decode(data.subarray(16, 20)) !== 'RGB ' ||
      new TextDecoder().decode(data.subarray(36, 40)) !== 'acsp'
    )
      throw Error('Profil ICC RGB tidak valid atau melebihi 1 MiB.');
    return data;
  }
  return null;
}

function readRasterMask(bytes: Bytes) {
  if (!bytes.length) return null;
  if (bytes.length < 18) throw Error('Metadata mask PSD terpotong.');
  const r = reader(bytes),
    top = r.i32(),
    left = r.i32(),
    bottom = r.i32(),
    right = r.i32(),
    background = r.u8(),
    flags = r.u8();
  const width = right - left,
    height = bottom - top;
  if (width < 0 || height < 0) throw Error('Dimensi mask PSD tidak valid.');
  return {
    top,
    left,
    width,
    height,
    background,
    relative: !!(flags & 1),
    disabled: !!(flags & 2),
    supported:
      bytes.length === 20 &&
      (flags & ~3) === 0 &&
      width <= MAX_DIM &&
      height <= MAX_DIM &&
      (background === 0 || background === 255),
  };
}

function readLayerExtra(extra: Bytes, top: number, left: number) {
  const r = reader(extra), end = extra.length;
  if (end < 12) throw Error('Metadata layer tidak valid.');
  const maskLen = r.u32();
  if (r.pos + maskLen + 5 > end) throw Error('Mask PSD terpotong.');
  const mask = readRasterMask(r.bytes(maskLen));
  const ranges = r.u32();
  if (r.pos + ranges + 1 > end) throw Error('Blending ranges PSD terpotong.');
  r.skip(ranges);
  const len = r.u8();
  if (r.pos + len + ((4 - ((len + 1) % 4)) % 4) > end) throw Error('Nama layer PSD terpotong.');
  let name = new TextDecoder('macintosh').decode(r.bytes(len));
  r.skip((4 - ((len + 1) % 4)) % 4);
  let group = 0,
    vectorMask = false;
  while (r.pos + 12 <= end) {
    const sig = r.str(4),
      key = r.str(4),
      size = r.u32(),
      next = r.pos + size;
    if (!['8BIM', '8B64'].includes(sig) || next > end) throw Error('Blok tambahan layer PSD tidak valid.');
    if (key === 'luni' && size >= 4) {
      const num = r.u32();
      if (num < 4096 && num * 2 <= next - r.pos) {
        let chars = '';
        for (let k = 0; k < num; k++) chars += String.fromCharCode(r.u16());
        name = chars.replace(/\0/g, '');
      }
    } else if ((key === 'lsct' || key === 'lsdk') && size >= 4) group = r.u32();
    else if (key === 'vmsk' || key === 'vsms') vectorMask = true;
    r.seek(next + (size % 2 && next < end ? 1 : 0));
  }
  if (mask?.relative) {
    mask.top += top;
    mask.left += left;
  }
  return { mask, name, group, vectorMask };
}

function selectLayerInfo(bytes: Bytes, start: number, length: number, sectionEnd: number, depth: Depth) {
  const base = { start, end: start + length };
  if (depth === 8 && length >= 2 && (bytes[start] || bytes[start + 1])) return base;
  const tagsStart = base.end + (length % 2);
  const available = Math.min(sectionEnd, bytes.length);
  if (tagsStart + 4 > available) return base;
  const tags = reader(bytes.subarray(tagsStart, available));
  tags.skip(tags.u32()); // Global layer mask precedes the document-level tagged blocks.
  const wanted = depth === 16 ? 'Lr16' : 'Layr';
  const validTag = (at: number) =>
    tags.b[at] === 0x38 && tags.b[at + 1] === 0x42 && tags.b[at + 2] === 0x49 && tags.b[at + 3] === 0x4d;
  while (tags.pos + 12 <= tags.b.length && validTag(tags.pos)) {
    tags.skip(4);
    const key = tags.str(4);
    const size = tags.u32();
    const body = tagsStart + tags.pos;
    if (body + size > sectionEnd) throw Error('Panjang metadata layer PSD tidak valid.');
    if (key === wanted) return { start: body, end: body + size };
    tags.skip(size);
    // Some PSD writers use even padding or omit it. Only accept exact block boundaries.
    if (!validTag(tags.pos)) {
      const padding = (4 - size % 4) % 4;
      tags.skip(size % 2 && validTag(tags.pos + 1) ? 1 : Math.min(padding, tags.b.length - tags.pos));
    }
  }
  return base;
}

function parsePSD(input: Bytes | ArrayBuffer): {width:number;height:number;depth:Depth;records:Layer[];profile:Bytes|null;mergedTransparency:boolean} {
  const r = reader(input);
  if (r.b.length > MAX_FILE) throw Error('PSD melebihi batas 64 MiB.');
  if (r.str(4) !== '8BPS' || r.u16() !== 1) throw Error('Hanya PSD standar, bukan PSB.');
  r.skip(6);
  const channels = r.u16(),
    height = r.u32(),
    width = r.u32(),
    depth = r.u16(),
    mode = r.u16();
  if (
    !width ||
    !height ||
    width > MAX_DIM ||
    height > MAX_DIM ||
    channels < 3 ||
    channels > 56 ||
    mode !== 3
  )
    throw Error('Gunakan PSD RGB 8 atau 16-bit dengan ukuran maksimal 4096 × 4096.');
  if (depth === 32) throw Error('PSD 32-bit memakai sampel float yang tidak dapat diekspor lossless ke PNG. Pilih PSD RGB 8 atau 16-bit.');
  if (depth !== 8 && depth !== 16) throw Error('Kedalaman warna PSD tidak didukung. Pilih RGB 8 atau 16-bit.');
  const sampleBytes = depth / 8;
  r.skip(r.u32());
  const profile = readICC(r.bytes(r.u32()));
  const sectionLen = r.u32(),
    sectionEnd = r.pos + sectionLen;
  if (sectionLen < 4) throw Error('Bagian layer PSD terpotong.');
  const infoLen = r.u32();
  if (r.pos + infoLen > sectionEnd) throw Error('Panjang bagian layer PSD tidak valid.');
  const block = selectLayerInfo(r.b, r.pos, infoLen, sectionEnd, depth);
  const infoEnd = Math.min(block.end, r.b.length);
  if (block.start + 2 > infoEnd) throw Error('PSD tidak memiliki layer terpisah.');
  r.seek(block.start);
  const signedCount = r.i16();
  const count = Math.abs(signedCount);
  if (!count || count > MAX_LAYERS) throw Error('Jumlah layer harus 1–100.');
  const records: Layer[] = [];
  let budget = 0;
  for (let i = 0; i < count; i++) {
    if (r.pos + 34 > infoEnd) throw Error('Rekaman layer PSD terpotong.');
    const top = r.i32(),
      left = r.i32(),
      bottom = r.i32(),
      right = r.i32(),
      w = right - left,
      h = bottom - top,
      n = r.u16();
    if (w < 0 || h < 0 || w > MAX_DIM || h > MAX_DIM || n > 56)
      throw Error('Dimensi atau channel layer tidak didukung.');
    if (r.pos + n * 6 + 16 > infoEnd) throw Error('Daftar channel PSD terpotong.');
    const ch: Channel[] = [];
    for (let j = 0; j < n; j++) ch.push({ id: r.i16(), len: r.u32() });
    let problem = r.str(4) === '8BIM' ? undefined : 'Blend signature PSD tidak valid.';
    const blend = r.str(4),
      opacity = r.u8(),
      clipping = r.u8(),
      flags = r.u8();
    r.skip(1);
    const extraLen = r.u32(),
      end = r.pos + extraLen;
    if (end > infoEnd) throw Error('Tabel metadata PSD terpotong. Offset channel tidak dapat dipastikan.');
    let mask: Layer['mask'] = null;
    let name = '', group = 0, vectorMask = false;
    const extra = r.bytes(extraLen);
    try {
      ({ mask, name, group, vectorMask } = readLayerExtra(extra, top, left));
    } catch (error) {
      problem ??= error instanceof Error ? error.message : 'Metadata layer tidak valid.';
    }
    const ids = new Set(ch.map((c) => c.id));
    if (ids.size !== ch.length) problem ??= 'Channel layer PSD duplikat.';
    const pixel = !!(w && h && !group && ids.has(0) && ids.has(1) && ids.has(2));
    const hasMask = !!mask || ids.has(-2) || ids.has(-3) || vectorMask;
    let maskStatus = 'none';
    if (hasMask) {
      if (vectorMask || ids.has(-3) || !mask) maskStatus = 'unsupported';
      else if (mask.disabled) maskStatus = 'disabled';
      else if (mask.supported && (ids.has(-2) || !mask.width || !mask.height)) maskStatus = 'applied';
      else maskStatus = 'unsupported';
    }
    if (pixel) {
      budget += w * h + (maskStatus === 'applied' && mask ? mask.width * mask.height : 0);
      if (budget * sampleBytes > MAX_PIXELS)
        throw Error('Total piksel layer dan mask terlalu besar untuk pemrosesan perangkat.');
    }
    records.push({
      index: i,
      name: name || 'Layer ' + (i + 1),
      top,
      left,
      width: w,
      height: h,
      blend,
      opacity,
      clipping,
      hidden: !!(flags & 2),
      hasMask,
      maskStatus,
      mask,
      group,
      pixel,
      ch,
      groupPath: [],
      effectiveHidden: false,
      problem,
    });
  }
  let offsetsKnown = true;
  for (const layer of records)
    for (const c of layer.ch) {
      if (!offsetsKnown) continue;
      c.offset = r.pos;
      if (r.pos + c.len > infoEnd) {
        offsetsKnown = false;
        continue;
      }
      c.data = r.bytes(c.len);
    }
  const groups: Layer[] = [];
  // PSD records are stacked bottom first. The group header follows its children.
  for (const layer of [...records].reverse()) {
    layer.groupPath = groups.map((group) => group.name);
    layer.effectiveHidden = layer.hidden || groups.some((group) => group.hidden);
    if (layer.group === 1 || layer.group === 2) groups.push(layer);
    if (layer.group === 3) groups.pop();
  }
  if (!records.some((x) => x.pixel)) throw Error('Tidak ada layer RGB raster yang dapat diekstrak.');
  return { width, height, depth, records, profile, mergedTransparency: signedCount < 0 };
}
async function inflateBounded(bytes: Bytes, expected: number) {
  if (typeof DecompressionStream !== 'function')
    throw Error('Browser ini belum mendukung PSD dengan kompresi ZIP.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const out = new Uint8Array(expected);
  let p = 0;
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      if (p + value.length > expected) throw Error('Channel ZIP melebihi dimensi layer.');
      out.set(value, p);
      p += value.length;
    }
  } finally {
    await stream.cancel().catch(() => {});
    stream.releaseLock();
  }
  if (p !== expected) throw Error('Channel ZIP tidak lengkap.');
  return out;
}
async function decodeChannel(c: Channel | undefined, w: number, h: number, depth: Depth) {
  const sampleBytes = depth / 8, stride = w * sampleBytes, size = stride * h;
  if (!Number.isSafeInteger(size) || w < 1 || h < 1 || w > MAX_DIM || h > MAX_DIM)
    throw Error('Dimensi channel tidak valid.');
  if (!c?.data) throw Error('Posisi channel tidak tersedia di bagian layer PSD.');
  const r = reader(c.data),
    kind = r.u16();
  if (kind === 0) {
    if (r.b.length - 2 !== size) throw Error('Panjang channel RAW tidak cocok.');
    return r.bytes(size);
  }
  if (kind === 2 || kind === 3) {
    const out = await inflateBounded(r.bytes(r.b.length - r.pos), size);
    if (kind === 3 && depth === 16) {
      const words = new DataView(out.buffer, out.byteOffset, out.byteLength);
      for (let row = 0; row < size; row += stride)
        for (let i = row + 2; i < row + stride; i += 2)
          words.setUint16(i, words.getUint16(i) + words.getUint16(i - 2));
    } else if (kind === 3) {
      for (let row = 0; row < size; row += stride)
        for (let i = row + 1; i < row + stride; i++) out[i] += out[i - 1];
    }
    return out;
  }
  if (kind !== 1) throw Error('Kompresi PSD tidak didukung: ' + kind);
  const lengths = Array.from({ length: h }, () => r.u16()),
    out = new Uint8Array(size);
  for (let y = 0; y < h; y++) {
    const row = reader(r.bytes(lengths[y]));
    let x = 0;
    while (row.pos < row.b.length) {
      const code = row.u8();
      if (code === 128) continue;
      if (code < 128) {
        const n = code + 1;
        if (x + n > stride) throw Error('RLE melebihi lebar layer.');
        out.set(row.bytes(n), y * stride + x);
        x += n;
      } else {
        const n = 257 - code;
        if (x + n > stride) throw Error('RLE melebihi lebar layer.');
        out.fill(row.u8(), y * stride + x, y * stride + x + n);
        x += n;
      }
    }
    if (x !== stride) throw Error('Baris RLE tidak lengkap.');
  }
  return out;
}

class ChannelError extends Error {
  readonly channel: number;
  readonly byteOffset?: number;

  constructor(message: string, channel: number, byteOffset?: number) {
    super(message);
    this.channel = channel;
    this.byteOffset = byteOffset;
  }
}

async function decodeLayerChannel(id: number, channel: Channel | undefined, width: number, height: number, depth: Depth) {
  try {
    return await decodeChannel(channel, width, height, depth);
  } catch (error) {
    throw new ChannelError(error instanceof Error ? error.message : 'Channel tidak dapat didekode.', id, channel?.offset);
  }
}

async function rgba(layer: Layer, depth: Depth) {
  const { width: w, height: h } = layer;
  const wide = depth === 16, sampleBytes = depth / 8, pixelBytes = 4 * sampleBytes;
  const data = new Uint8ClampedArray(w * h * pixelBytes);
  const words = new DataView(data.buffer);
  for (let i = 3 * sampleBytes; i < data.length; i += pixelBytes) {
    if (wide) words.setUint16(i, 65535);
    else data[i] = 255;
  }
  for (const channel of layer.ch) {
    const offset = channel.id === -1 ? 3 : channel.id;
    if (offset < 0 || offset > 3 || channel.id === 3) continue;
    const decoded = await decodeLayerChannel(channel.id, channel, w, h, depth);
    for (let source = 0, target = offset * sampleBytes; source < decoded.length;
      source += sampleBytes, target += pixelBytes) {
      data[target] = decoded[source];
      if (wide) data[target + 1] = decoded[source + 1];
    }
  }
  if (layer.maskStatus === 'applied' && layer.mask) {
    const { mask, left, top } = layer;
    const maskChannel = layer.ch.find((channel) => channel.id === -2);
    const maskPixels =
      mask.width && mask.height ? await decodeLayerChannel(-2, maskChannel, mask.width, mask.height, depth) : null;
    const maskWords = maskPixels && wide ? new DataView(maskPixels.buffer, maskPixels.byteOffset, maskPixels.byteLength) : null;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const mx = x + left - mask.left,
          my = y + top - mask.top;
        const inside = maskPixels && mx >= 0 && my >= 0 && mx < mask.width && my < mask.height;
        const i = my * mask.width + mx;
        const alpha = (y * w + x) * pixelBytes + 3 * sampleBytes;
        if (wide) {
          const sample = inside && maskWords ? maskWords.getUint16(i * 2) : mask.background * 257;
          words.setUint16(alpha, Math.floor(words.getUint16(alpha) * sample / 65535));
        } else {
          const sample = inside ? maskPixels[i] : mask.background;
          data[alpha] = Math.floor(data[alpha] * sample / 255);
        }
      }
  }
  return data;
}
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let x = i;
  for (let j = 0; j < 8; j++) x = x & 1 ? 0xedb88320 ^ (x >>> 1) : x >>> 1;
  return x >>> 0;
});
function updateCRC(crc: number, bytes: Uint8Array) {
  let value = crc;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return value;
}

function crc32(bytes: Bytes) {
  return (updateCRC(0xffffffff, bytes) ^ 0xffffffff) >>> 0;
}

async function blobCRC(blob: Blob, check: () => void) {
  const reader = blob.stream().getReader();
  let crc = 0xffffffff;
  try {
    for (;;) {
      check();
      const chunk = await reader.read();
      if (chunk.done) return (crc ^ 0xffffffff) >>> 0;
      crc = updateCRC(crc, chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function zipStore(files: Entry[]) {
  const parts = [],
    central = [];
  let offset = 0,
    centralSize = 0;
  const enc = new TextEncoder();
  for (const file of files) {
    const entry = file.name.startsWith('layers/') ? file.name.slice('layers/'.length) : file.name;
    if (!entry || /[\\/:\x00-\x1f]/.test(entry) || entry === '.' || entry === '..')
      throw Error('Nama entri ZIP tidak valid.');
    const name = enc.encode(file.name),
      { blob, crc } = file,
      size = blob.size;
    const h = new Uint8Array(30 + name.length),
      d = new DataView(h.buffer);
    d.setUint32(0, 0x04034b50, true);
    d.setUint16(4, 20, true);
    d.setUint16(6, 0x800, true);
    d.setUint16(12, 33, true);
    d.setUint32(14, crc, true);
    d.setUint32(18, size, true);
    d.setUint32(22, size, true);
    d.setUint16(26, name.length, true);
    h.set(name, 30);
    const c = new Uint8Array(46 + name.length),
      v = new DataView(c.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 20, true);
    v.setUint16(8, 0x800, true);
    v.setUint16(14, 33, true);
    v.setUint32(16, crc, true);
    v.setUint32(20, size, true);
    v.setUint32(24, size, true);
    v.setUint16(28, name.length, true);
    v.setUint32(42, offset, true);
    c.set(name, 46);
    parts.push(h, blob);
    central.push(c);
    offset += h.length + size;
    centralSize += c.length;
    if (offset + centralSize > 0xffffffff) throw Error('ZIP terlalu besar.');
  }
  const end = new Uint8Array(22),
    e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
function safeName(name: string) {
  const cleaned = String(name)
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_')
    .replace(/^\.+|[. ]+$/g, '');
  const encoder = new TextEncoder();
  let output = '',
    bytes = 0;
  for (const character of Array.from(cleaned).slice(0, 100)) {
    bytes += encoder.encode(character).length;
    if (bytes > 240) break; // Reserve space for the index and extension on byte-limited file systems.
    output += character;
  }
  return output.replace(/[. ]+$/g, '') || 'layer';
}
const MAX_OUTPUT = 96 * 1024 * 1024;
const yieldUI = () => new Promise((resolve) => setTimeout(resolve, 0));

function pngChunk(type: string, data: Bytes) {
  const chunk = new Uint8Array(data.length + 12),
    view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(new TextEncoder().encode(type), 4);
  chunk.set(data, 8);
  view.setUint32(chunk.length - 4, crc32(chunk.subarray(4, chunk.length - 4)));
  return chunk;
}

async function deflate(rows: Bytes) {
  let compressed;
  if (typeof CompressionStream === 'function') {
    const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'));
    compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  } else {
    const blocks = Math.ceil(rows.length / 65535);
    compressed = new Uint8Array(rows.length + blocks * 5 + 6);
    compressed.set([0x78, 0x01]);
    let at = 2,
      a = 1,
      b = 0;
    for (let start = 0; start < rows.length; ) {
      const length = Math.min(65535, rows.length - start),
        end = start + length;
      compressed.set(
        [Number(end === rows.length), length & 255, length >>> 8, ~length & 255, (~length >>> 8) & 255],
        at,
      );
      compressed.set(rows.subarray(start, end), at + 5);
      for (let i = start; i < end; i++) {
        a = (a + rows[i]) % 65521;
        b = (b + a) % 65521;
      }
      at += length + 5;
      start = end;
    }
    new DataView(compressed.buffer).setUint32(at, (b << 16) | a);
  }
  return compressed;
}

async function encodePNG(data: Bytes | Pixels, width: number, height: number, depth: Depth, profileChunk?: Bytes | null) {
  const header = new Uint8Array(13),
    view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = depth;
  header[9] = 6;
  // Encode straight RGBA without the canvas premultiply/unpremultiply round trip.
  const stride = width * 4 * (depth / 8),
    rows = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++)
    rows.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const compressed = await deflate(rows);
  return new Blob(
    [
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      pngChunk('IHDR', header),
      ...(profileChunk ? [profileChunk] : []),
      pngChunk('IDAT', compressed),
      pngChunk('IEND', new Uint8Array()),
    ],
    { type: 'image/png' },
  );
}

async function pngColorProfile(profile: Bytes | null) {
  if (!profile) return null;
  const prefix = new TextEncoder().encode('PSD RGB\0\0');
  const compressed = await deflate(profile),
    data = new Uint8Array(prefix.length + compressed.length);
  data.set(prefix);
  data.set(compressed, prefix.length);
  return pngChunk('iCCP', data);
}

function canvasPixels(pixels: Pixels, layer: Layer, width: number, height: number, depth: Depth) {
  const pixelBytes = 4 * (depth / 8);
  const out = new Uint8Array(width * height * pixelBytes);
  const x = Math.max(0, layer.left),
    y = Math.max(0, layer.top);
  const right = Math.min(width, layer.left + layer.width),
    bottom = Math.min(height, layer.top + layer.height);
  for (let row = y; right > x && row < bottom; row++) {
    const start = ((row - layer.top) * layer.width + x - layer.left) * pixelBytes;
    out.set(pixels.subarray(start, start + (right - x) * pixelBytes), (row * width + x) * pixelBytes);
  }
  return out;
}

function layerMetadata(layer: Layer) {
  const {
    index,
    name,
    left,
    top,
    width,
    height,
    opacity,
    blend,
    hidden,
    group,
    hasMask,
    maskStatus,
    clipping,
    pixel,
    groupPath,
    effectiveHidden,
  } = layer;
  return {
    index,
    name,
    left,
    top,
    width,
    height,
    opacity,
    blend,
    hidden,
    group,
    hasMask,
    maskStatus,
    clipping,
    pixel,
    groupPath,
    effectiveHidden,
  };
}

async function thumbnail(data: Pixels, width: number, height: number, depth: Depth) {
  const scale = Math.min(1, 128 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale)),
    h = Math.max(1, Math.round(height * scale));
  if (depth === 8 && typeof OffscreenCanvas === 'function' && width * height <= 1024 * 1024) {
    const source = new OffscreenCanvas(width, height),
      out = new OffscreenCanvas(w, h);
    source.getContext('2d')!.putImageData(new ImageData(data, width, height), 0, 0);
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, 0, 0, w, h);
    source.width = source.height = 1;
    return out.convertToBlob({ type: 'image/png' });
  }
  const out = new Uint8Array(w * h * 4);
  const sampleBytes = depth / 8;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const offset = (Math.floor((y * height) / h) * width + Math.floor((x * width) / w)) * 4 * sampleBytes;
      for (let component = 0; component < 4; component++)
        out[(y * w + x) * 4 + component] = data[offset + component * sampleBytes];
    }
  return encodePNG(out, w, h, 8);
}

export async function runJob(
  file: File,
  options: Options,
  report: (event: Update) => void,
  active = () => true,
) {
  function check() {
    if (!active()) throw Error('Dibatalkan.');
  }
  if (file.size > MAX_FILE) throw Error('PSD melebihi batas 64 MiB.');
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw Error('File PSD tidak dapat dibaca. Pilih ulang file dari penyimpanan perangkat.');
  }
  check();
  const psd = parsePSD(bytes);
  const sampleBytes = psd.depth / 8;
  if (
    options.fallback &&
    psd.records.reduce(
      (sum, layer) =>
        sum +
        (layer.pixel
          ? layer.width * layer.height +
            (layer.maskStatus === 'applied' && layer.mask ? layer.mask.width * layer.mask.height : 0)
          : 0),
      0,
    ) * sampleBytes >
      4 * 1024 * 1024
  )
    throw Error('Browser tanpa Worker mendukung hingga 4 juta piksel layer untuk PSD 8-bit atau 2 juta untuk PSD 16-bit.');
  check();
  const raster = psd.records.filter((layer) => layer.pixel);
  const selected = new Set(options.indices);
  const layers = options.preview ? raster : raster.filter((layer) => selected.has(layer.index));
  const mode = options.full ? 'original-canvas' : 'trimmed';
  if (!layers.length) throw Error('Pilih setidaknya satu layer.');
  if (
    !options.preview &&
    options.full &&
    psd.width * psd.height * layers.length * sampleBytes > (options.fallback ? 4 * 1024 * 1024 : MAX_PIXELS)
  )
    throw Error('Ekspor kanvas penuh melebihi batas piksel. Pilih lebih sedikit layer atau gunakan Trimmed.');
  const manifest = {
    format: 'nexora-psd-layers-v2',
    width: psd.width,
    height: psd.height,
    depth: psd.depth,
    exportMode: mode,
    stacking: 'bottom-to-top',
    iccProfile: !!psd.profile,
    mergedTransparency: psd.mergedTransparency,
    notes:
      'RGB asli dengan alpha dan mask raster yang didukung. Opasitas layer, clipping, efek, mask kompleks dan blend mode tidak diterapkan pada PNG.',
    layers: new Array<
      Metadata & {
        file: string;
        stackingOrder: number;
        status: RecordStatus;
        visible: boolean;
        exportMode: string;
        x: number;
        y: number;
        exportWidth: number;
        exportHeight: number;
      }
    >(),
  };
  const files: Entry[] = [];
  const errors: LayerFailure[] = [];
  const profileChunk = options.preview ? null : await pngColorProfile(psd.profile);
  let total = 0;
  if (options.preview)
    report({ type: 'info', width: psd.width, height: psd.height, depth: psd.depth, layers: psd.records.map(layerMetadata) });
  for (const [i, layer] of layers.entries()) {
    await yieldUI();
    check();
    let data: Pixels;
    try {
      if (layer.problem) throw Error(layer.problem);
      data = await rgba(layer, psd.depth);
    } catch (error) {
      const failure = {
        index: layer.index,
        name: layer.name,
        message: error instanceof Error ? error.message : 'Layer tidak dapat didekode.',
        ...(error instanceof ChannelError ? { channel: error.channel, byteOffset: error.byteOffset } : {}),
      };
      errors.push(failure);
      report({ type: 'layer-error', failure });
      report({ type: 'progress', done: i + 1, total: layers.length });
      continue;
    }
    check();
    if (options.preview) {
      report({
        type: 'thumbnail',
        index: layer.index,
        blob: await thumbnail(data, layer.width, layer.height, psd.depth),
      });
    } else {
      const width = options.full ? psd.width : layer.width,
        height = options.full ? psd.height : layer.height;
      const pixels = options.full ? canvasPixels(data, layer, width, height, psd.depth) : data;
      const png = await encodePNG(pixels, width, height, psd.depth, profileChunk);
      check();
      total += png.size;
      if (total > MAX_OUTPUT) throw Error('Ekspor melebihi batas 96 MiB.');
      const name = 'layers/' + String(layer.index + 1).padStart(3, '0') + '_' + safeName(layer.name) + '.png';
      const crc = await blobCRC(png, check);
      check();
      files.push({ name, blob: png, crc });
      manifest.layers.push({
        ...layerMetadata(layer),
        file: name,
        stackingOrder: layer.index,
        status: 'SUCCESS',
        visible: !layer.hidden,
        exportMode: mode,
        x: options.full ? 0 : layer.left,
        y: options.full ? 0 : layer.top,
        exportWidth: width,
        exportHeight: height,
      });
    }
    report({ type: 'progress', done: i + 1, total: layers.length });
  }
  if (errors.length === layers.length) throw Error('Tidak ada layer yang berhasil dipulihkan.');
  if (options.preview) {
    // No raster views are used after this point, so the worker can transfer the source.
    if (options.snapshot) report({ type: 'snapshot', bytes });
    return;
  }
  const failed = new Set(errors.map(({ index }) => index));
  const exported = new Map(manifest.layers.map(({ index, file }) => [index, file]));
  const records = psd.records.map((layer) => {
    const file = exported.get(layer.index) ?? null;
    const status: RecordStatus = file ? 'SUCCESS' : failed.has(layer.index) ? 'FAILED' : 'SKIPPED';
    const reason = status === 'FAILED' ? 'decode failed' : layer.group ? 'group-marker'
      : layer.pixel ? 'not selected' : 'no RGB raster';
    return {
      ...layerMetadata(layer), status, file, stackingOrder: layer.index,
      visible: !layer.hidden, x: layer.left, y: layer.top,
      ...(status === 'SUCCESS' ? {} : { reason }),
    };
  });
  const skipped = records.filter(({ status }) => status !== 'SUCCESS');
  const warnings = manifest.layers.filter(({ maskStatus }) => maskStatus === 'unsupported')
    .map(({ index, name }) => ({ index, name, code: 'UNSUPPORTED_MASK', message: 'Mask kompleks tidak diterapkan.' }));
  const status = errors.length || warnings.length ? 'PARTIAL_SUCCESS' : 'SUCCESS';
  const encoder = new TextEncoder();
  const reportData = {
    status, detected: raster.length, selected: layers.length, extracted: files.length,
    failed: errors.length, skipped: records.length - layers.length, errors, warnings,
    records: records.length, layers: records, depth: psd.depth, mergedTransparency: psd.mergedTransparency,
  };
  const details = errors.map(({ index, name, message, channel, byteOffset }) =>
    `${index + 1}. ${name.replace(/[\x00-\x1f\x7f]/g, ' ')}${channel === undefined ? '' : ` · channel ${channel}`}${byteOffset === undefined ? '' : ` · byte ${byteOffset}`} · ${message}`);
  function reportEntry(name: string, content: string) {
    const bytes = encoder.encode(content);
    return { name, blob: new Blob([bytes]), crc: crc32(bytes) };
  }
  files.push(
    reportEntry('manifest.json', JSON.stringify({ ...manifest, status, records, skipped }, null, 2)),
    reportEntry('extraction-report.json', JSON.stringify(reportData, null, 2)),
    reportEntry('extraction-report.txt', [
      reportData.status, `${reportData.extracted}/${reportData.selected} layer dipulihkan`,
      ...details, ...warnings.map(({ index, message }) => `${index + 1}. ${message}`),
    ].join('\n')),
  );
  return zipStore(files);
}
