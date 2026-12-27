import type { Draw, Progress, VideoSample } from './types.ts';
type Timing = { timestamp: number; duration: number };
import { muxAvc } from './mp4.ts';
// Minimal WebM writer for a single VP8 video track. No audio or custom metadata.
const bytes = (...v: number[]) => Uint8Array.from(v);
function num(value: number | bigint, min = 1) {
  let n = BigInt(value),
    a = [];
  do {
    a.unshift(Number(n & 255n));
    n >>= 8n;
  } while (n);
  while (a.length < min) a.unshift(0);
  return Uint8Array.from(a);
}
const str = (v: string) => new TextEncoder().encode(v);
function element(id: number, ...parts: Uint8Array[]) {
  const length = parts.reduce((n, p) => n + p.length, 0);
  let w = 1;
  while (BigInt(length) >= (1n << BigInt(7 * w)) - 1n) w++;
  const head = [num(id), num((1n << BigInt(7 * w)) + BigInt(length), w)];
  const a = new Uint8Array(length + head[0].length + w);
  let p = 0;
  for (const b of [...head, ...parts]) {
    a.set(b, p);
    p += b.length;
  }
  return a;
}
function f64(value: number) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, value);
  return b;
}
export function videoTimeline(seconds: number, fps: number) {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 12 || ![12, 24, 30, 60].includes(fps))
    throw Error('Durasi atau FPS tidak valid.');
  const count = seconds * fps;
  return Array.from({ length: count }, (_, i) => {
    const timestamp = Math.round((i * 1e6) / fps);
    return { phase: i / count, timestamp, duration: Math.round(((i + 1) * 1e6) / fps) - timestamp };
  });
}
export function muxVp8(frames: VideoSample[], width: number, height: number, fps: number, durationMs: number) {
  const E = element,
    U = (id: number, n: number) => E(id, num(n)),
    S = (id: number, s: string) => E(id, str(s));
  const header = E(
    0x1a45dfa3,
    U(0x4286, 1),
    U(0x42f7, 1),
    U(0x42f2, 4),
    U(0x42f3, 8),
    S(0x4282, 'webm'),
    U(0x4287, 2),
    U(0x4285, 2),
  );
  const info = E(
    0x1549a966,
    U(0x2ad7b1, 1000000),
    E(0x4489, f64(durationMs)),
    S(0x4d80, 'Nexora'),
    S(0x5741, 'Nexora'),
  );
  const transparent = Boolean(frames[0]?.alpha);
  const track = E(
    0x1654ae6b,
    E(
      0xae,
      U(0xd7, 1),
      U(0x73c5, 1),
      U(0x83, 1),
      U(0x23e383, Math.round(1e9 / fps)),
      S(0x86, 'V_VP8'),
      E(0xe0, U(0xb0, width), U(0xba, height), ...(transparent ? [U(0x53c0, 1)] : [])),
    ),
  );
  const clusters = [];
  let start = 0,
    blocks: Uint8Array<ArrayBuffer>[] = [];
  for (const [index, f] of frames.entries()) {
    const ts = Math.round(f.timestamp / 1000);
    if (f.key && blocks.length) {
      clusters.push(E(0x1f43b675, U(0xe7, start), ...blocks));
      blocks = [];
      start = ts;
    }
    const delta = ts - start;
    if (transparent) {
      if (!f.alpha) throw Error('Frame alpha tidak lengkap.');
      // WebM alpha method 1: BlockAddID 1 carries a second VP8 bitstream.
      // A BlockGroup without ReferenceBlock is a random-access point.
      const previous = frames[index - 1];
      const reference = f.key ? [] : [E(0xfb, bytes((Math.round(previous.timestamp / 1000) - ts) & 255))];
      blocks.push(
        E(
          0xa0,
          E(0xa1, bytes(0x81, delta >> 8, delta & 255, 0), f.data),
          ...reference,
          E(0x75a1, E(0xa6, U(0xee, 1), E(0xa5, f.alpha))),
        ),
      );
    } else {
      blocks.push(E(0xa3, bytes(0x81, delta >> 8, delta & 255, f.key ? 0x80 : 0), f.data));
    }
  }
  if (blocks.length) clusters.push(E(0x1f43b675, U(0xe7, start), ...blocks));
  // Unknown-size Segment lets the Blob keep the clusters in separate buffers.
  return new Blob(
    [header, num(0x18538067), bytes(0x01, 255, 255, 255, 255, 255, 255, 255), info, track, ...clusters],
    { type: 'video/webm' },
  );
}
// WebGL stores premultiplied color with the origin at the lower left.
// VP8 needs straight color and a top-down, full-range alpha plane.
function alphaFrames(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl');
  if (!gl) throw Error('WebGL tidak tersedia.');
  const { width, height } = canvas;
  const pixels = width * height;
  const rgba = new Uint8Array(pixels * 4);
  const color = new Uint8ClampedArray(pixels * 4);
  const opacity = new Uint8Array(pixels + 2 * Math.ceil(width / 2) * Math.ceil(height / 2));
  opacity.fill(128, pixels);
  return (timing: Timing, encode: (frame: VideoFrame, mask: boolean) => void) => {
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('Gagal membaca alpha dari WebGL.');
    for (let y = 0; y < height; y++) {
      let src = (height - 1 - y) * width * 4;
      for (let i = y * width; i < (y + 1) * width; i++, src += 4) {
        const a = rgba[src + 3],
          gain = a ? 255 / a : 0;
        opacity[i] = a;
        color[4 * i] = rgba[src] * gain;
        color[4 * i + 1] = rgba[src + 1] * gain;
        color[4 * i + 2] = rgba[src + 2] * gain;
        color[4 * i + 3] = 255;
      }
    }
    const init = { ...timing, codedWidth: width, codedHeight: height };
    encode(new VideoFrame(color, { ...init, format: 'RGBX' }), false);
    encode(new VideoFrame(opacity, { ...init, format: 'I420', colorSpace: { fullRange: true } }), true);
  };
}

export async function exportFixed(
  canvas: HTMLCanvasElement,
  draw: (phase: Parameters<Draw>[0]) => void | Promise<void>,
  seconds: number,
  fps: number,
  onProgress: Progress = () => {},
  mp4 = false,
  transparent = false,
  signal?: AbortSignal,
  sequential = false,
) {
  if (mp4 && transparent) throw Error('Pilih WebM atau urutan PNG untuk latar transparan.');
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined')
    throw Error('WebCodecs tidak tersedia. Pilih urutan PNG.');
  const timeline = videoTimeline(seconds, fps),
    { width, height } = canvas;
  // Request the lowest AVC baseline level covering both frame size and throughput.
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const levels: [number, number, string][] = [
    [3600, 108000, '1f'],
    [5120, 216000, '20'],
    [8192, 245760, '28'],
    [8704, 522240, '2a'],
    [22080, 589824, '32'],
    [36864, 983040, '33'],
    [36864, 2073600, '34'],
    [139264, 4177920, '3c'],
  ];
  const level = levels.find(([size, rate]) => blocks <= size && blocks * fps <= rate);
  const config: VideoEncoderConfig = {
    codec: mp4 ? 'avc1.4200' + (level?.[2] ?? '34') : 'vp8',
    width,
    height,
    bitrate: mp4 ? Math.max(6000000, Math.min(13000000, Math.round(width * height * fps * 0.48))) : 6000000,
    framerate: fps,
    latencyMode: mp4 ? 'quality' : 'realtime',
  };
  if (mp4) config.avc = { format: 'avc' };
  if (mp4 && !(await VideoEncoder.isConfigSupported(config)).supported) {
    config.latencyMode = 'realtime';
    config.bitrate = 6000000;
  }
  if (!(await VideoEncoder.isConfigSupported(config)).supported)
    throw Error(
      transparent
        ? 'WebM transparan tidak tersedia untuk ukuran ini.'
        : 'Encoder tidak mendukung format atau ukuran ini. Coba WebM atau urutan PNG.',
    );
  const frames: VideoSample[] = [],
    masks: VideoSample[] = [];
  const split = transparent ? alphaFrames(canvas) : null;
  // Let AVC rate control settle on the end of the previous cycle. Force
  // an independent keyframe at phase zero and exclude the preroll from
  // the muxed timeline. In particular, keep the original microsecond grid.
  const warmup = mp4 ? 8 : 0,
    shift = Math.round((1e6 * warmup) / fps);
  let failed: DOMException | undefined, description: AllowSharedBufferSource | undefined;
  const createEncoder = (target: VideoSample[]) =>
    new VideoEncoder({
      output(chunk, metadata) {
        if (metadata?.decoderConfig?.description) description = metadata.decoderConfig.description;
        if (chunk.timestamp < shift) return;
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        target.push({ data, timestamp: chunk.timestamp - shift, key: chunk.type === 'key' });
      },
      error(e) {
        failed = e;
      },
    });
  const encoder = createEncoder(frames);
  let maskEncoder: VideoEncoder | undefined;
  try {
    encoder.configure(config);
    if (transparent) {
      maskEncoder = createEncoder(masks);
      maskEncoder.configure(config);
    }
    // Bound queued raw frames on high-resolution mobile exports.
    const queueLimit = Math.max(
      width * height > 4194304 ? 1 : 2,
      Math.min(8, Math.floor((16 * 1024 * 1024) / (width * height * 4))),
    );
    for (let i = -warmup; i < timeline.length; i++) {
      signal?.throwIfAborted();
      if (failed) throw failed;
      const { phase, timestamp, duration } = timeline[(i + timeline.length) % timeline.length];
      // Stateful renderers prime AVC with frame zero, then advance only forward.
      const rendering = draw(sequential && i < 0 ? 0 : phase);
      if (rendering) await rendering;
      const timing = {
        timestamp: i < 0 ? Math.round(((i + warmup) * 1e6) / fps) : timestamp + shift,
        duration,
      };
      const encode = (frame: VideoFrame, mask: boolean) => {
        try {
          const target = mask ? maskEncoder : encoder;
          if (!target) throw Error('Encoder alpha tidak tersedia.');
          target.encode(frame, { keyFrame: i === -warmup || i % fps === 0 });
        } finally {
          frame.close();
        }
      };
      if (split) split(timing, encode);
      else encode(new VideoFrame(canvas, { ...timing, alpha: 'discard' }), false);
      if (encoder.encodeQueueSize + (maskEncoder?.encodeQueueSize || 0) >= queueLimit)
        await Promise.all([encoder.flush(), maskEncoder?.flush()]);
      if (i >= 0 && i % 8 === 0) {
        onProgress(i, timeline.length);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    await Promise.all([encoder.flush(), maskEncoder?.flush()]);
    if (failed) throw failed;
    if (mp4 && frames.some((f, i) => f.timestamp !== timeline[i]?.timestamp))
      throw Error('Encoder AVC mengubah urutan frame. Pilih WebM.');
    frames.sort((a, b) => a.timestamp - b.timestamp);
    if (
      frames.length !== timeline.length ||
      !frames[0]?.key ||
      frames.some((f, i) => f.timestamp !== timeline[i].timestamp)
    )
      throw Error('Encoder melewatkan frame. Coba 30 FPS atau urutan PNG.');
    if (mp4) return muxAvc(frames, width, height, fps, description);
    if (transparent) {
      masks.sort((a, b) => a.timestamp - b.timestamp);
      if (masks.length !== frames.length || masks.some((m, i) => m.timestamp !== frames[i].timestamp))
        throw Error('Frame alpha tidak lengkap. Pilih urutan PNG.');
      frames.forEach((frame, i) => {
        frame.alpha = masks[i].data;
        frame.key = frame.key && masks[i].key;
      });
      if (!frames[0].key) throw Error('Frame awal alpha gagal. Pilih urutan PNG.');
    }
    return muxVp8(frames, width, height, fps, seconds * 1000);
  } finally {
    if (maskEncoder && maskEncoder.state !== 'closed') maskEncoder.close();
    if (encoder.state !== 'closed') encoder.close();
  }
}
