import type { VideoSample } from './types.ts';
// One constant-rate AVC track. Baseline, no B frames, decode order = display order.
// A single mdat chunk precedes moov so the sample offset is known in advance.
const U8 = (...v: number[]) => Uint8Array.from(v),
  str = (s: string) => new TextEncoder().encode(s);
const u16 = (n: number) => U8(n >>> 8, n),
  u32 = (n: number) => U8(n >>> 24, n >>> 16, n >>> 8, n),
  zero = (n: number) => new Uint8Array(n);
function box(name: string, ...payload: Uint8Array[]) {
  const size = payload.reduce((n, a) => n + a.length, 8);
  const out = new Uint8Array(size);
  out.set(u32(size));
  out.set(str(name), 4);
  let offset = 8;
  for (const data of payload) {
    out.set(data, offset);
    offset += data.length;
  }
  return out;
}
const full = (name: string, ...parts: Uint8Array[]) => box(name, zero(4), ...parts);
export function muxAvc(frames: VideoSample[], width: number, height: number, fps: number, description?: AllowSharedBufferSource) {
  if (!description) throw Error('Encoder tidak menyediakan avcC. Pilih WebM.');
  const count = frames.length,
    keys = frames.flatMap((f, i) => (f.key ? [u32(i + 1)] : []));
  const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'));
  const matrix = U8(...u32(65536), ...zero(12), ...u32(65536), ...zero(12), ...u32(0x40000000));
  const time = U8(...zero(8), ...u32(fps), ...u32(count));
  const mvhd = full('mvhd', time, u32(65536), u16(256), zero(10), matrix, zero(24), u32(2));
  const tkhd = box(
    'tkhd',
    u32(7),
    zero(8),
    u32(1),
    zero(4),
    u32(count),
    zero(16),
    matrix,
    u32(width * 65536),
    u32(height * 65536),
  );
  const mdhd = full('mdhd', time, u16(0x55c4), zero(2));
  const hdlr = full('hdlr', zero(4), str('vide'), zero(12), str('Video\0'));
  const dinf = box('dinf', full('dref', u32(1), box('url ', u32(1))));
  const avc = box(
    'avc1',
    zero(6),
    u16(1),
    zero(16),
    u16(width),
    u16(height),
    u32(72 << 16),
    u32(72 << 16),
    zero(4),
    u16(1),
    zero(32),
    u16(24),
    u16(65535),
    box('avcC', (ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : new Uint8Array(description))),
  );
  const stbl = box(
    'stbl',
    full('stsd', u32(1), avc),
    full('stts', u32(1), u32(count), u32(1)),
    full('stss', u32(keys.length), ...keys),
    full('stsc', u32(1), u32(1), u32(count), u32(1)),
    full('stsz', zero(4), u32(count), ...frames.map((f) => u32(f.data.length))),
    full('stco', u32(1), u32(ftyp.length + 8)),
  );
  const minf = box('minf', box('vmhd', u32(1), zero(8)), dinf, stbl);
  const moov = box('moov', mvhd, box('trak', tkhd, box('mdia', mdhd, hdlr, minf)));
  const size = frames.reduce((n, f) => n + f.data.length, 8);
  return new Blob([ftyp, u32(size), str('mdat'), ...frames.map((f) => f.data), moov], { type: 'video/mp4' });
}
