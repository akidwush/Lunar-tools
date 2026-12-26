import type { Draw, Progress } from './types.ts';

const FORMATS = ['video/mp4;codecs=avc1.42001f', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

export async function recordCompatible(canvas: HTMLCanvasElement, draw: Draw, seconds: number, fps: number,
  progress: Progress, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    throw Error('Perekaman video lokal tidak didukung. Pilih urutan PNG.');
  }
  const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
  if (!mimeType) throw Error('Tidak ada codec video kompatibel.');

  draw(0);
  const stream = canvas.captureStream(fps);
  let recorder: MediaRecorder | undefined;
  let frame = 0, timeout = 0;
  let abort: (() => void) | undefined;
  try {
    const active = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 });
    recorder = active;
    return await new Promise<Blob>((resolve, reject) => {
      const chunks: Blob[] = [];
      let size = 0;
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      timeout = window.setTimeout(() => reject(Error('Perekaman terlalu lama.')), seconds * 1000 + 10000);
      active.ondataavailable = ({ data }) => {
        size += data.size;
        if (size > 64 * 1024 * 1024) reject(Error('Video kompatibel melebihi 64 MiB.'));
        else if (data.size) chunks.push(data);
      };
      active.onerror = () => reject(Error('Perekaman video gagal.'));
      active.onstop = () => {
        if (size) resolve(new Blob(chunks, { type: active.mimeType }));
        else reject(Error('Video kosong.'));
      };
      active.start();
      const start = performance.now();
      const tick = (now: number) => {
        const elapsed = (now - start) / 1000;
        if (elapsed >= seconds) {
          active.stop();
          return;
        }
        try {
          draw(elapsed / seconds);
          progress(elapsed, seconds);
          frame = requestAnimationFrame(tick);
        } catch (error) {
          reject(error);
        }
      };
      frame = requestAnimationFrame(tick);
    });
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
    window.clearTimeout(timeout);
    cancelAnimationFrame(frame);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    for (const track of stream.getTracks()) track.stop();
  }
}
