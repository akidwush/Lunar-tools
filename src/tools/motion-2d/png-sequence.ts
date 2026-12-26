import type { Draw, Progress } from './types.ts';
import { videoTimeline } from './video.ts';

// Store PNGs without re-compression. Use Blob parts so encoded frames do
// not need to stay in the JS heap. Bound the complete archive on mobile.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let b = 0; b < 8; b++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
export async function pngSequence(canvas: HTMLCanvasElement, draw: Draw, seconds: number, fps: number, progress: Progress, signal?: AbortSignal) {
  const frames = videoTimeline(seconds, fps);
  const files = [],
    headers = [];
  let offset = 0,
    bytes = 0;
  const encoder = new TextEncoder();
  for (const [i, f] of frames.entries()) {
    signal?.throwIfAborted();
    draw(f.phase);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob || offset + blob.size > 128 * 1024 * 1024)
      throw Error('Urutan PNG melebihi batas 128 MB atau gagal disimpan. Kurangi resolusi atau durasi.');
    const name = encoder.encode('frame-' + String(i).padStart(4, '0') + '.png');
    let crc = -1;
    for (const n of new Uint8Array(await blob.arrayBuffer())) crc = table[(crc ^ n) & 255] ^ (crc >>> 8);
    const header = new Uint8Array(30 + name.length),
      d = new DataView(header.buffer);
    d.setUint32(0, 0x04034b50, true);
    d.setUint16(4, 20, true);
    d.setUint16(12, 33, true);
    d.setUint32(14, ~crc, true);
    d.setUint32(18, blob.size, true);
    d.setUint32(22, blob.size, true);
    d.setUint16(26, name.length, true);
    header.set(name, 30);
    const directory = new Uint8Array(46 + name.length),
      view = new DataView(directory.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    directory.set(header.subarray(4, 30), 6);
    view.setUint32(42, offset, true);
    directory.set(name, 46);
    headers.push(directory);
    files.push(header, blob);
    offset += header.length + blob.size;
    bytes += directory.length;
    progress(i, frames.length);
  }
  const end = new Uint8Array(22),
    v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, frames.length, true);
  v.setUint16(10, frames.length, true);
  v.setUint32(12, bytes, true);
  v.setUint32(16, offset, true);
  return new Blob([...files, ...headers, end], { type: 'application/zip' });
}
