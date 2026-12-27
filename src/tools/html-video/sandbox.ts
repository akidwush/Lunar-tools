import { installDomCapture } from './dom-capture';

// The Asu HTML Motion Lab bootstrap must be
// self-contained because its source runs inside the opaque preview frame.
export const MAX_HTML_BYTES = 200_000;
export const HTML_VIDEO_FPS = [12, 24, 30, 60] as const;
export type CaptureMode = 'canvas' | 'document';
const MAX_SOURCE_PIXELS = 1920 * 1080;
const CHANNEL = 'lunar-canvas-preview';
const CSP = [
  "default-src 'none'", "base-uri 'none'", "form-action 'none'",
  "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
  'img-src data: blob:', 'font-src data:', "connect-src 'none'",
  "frame-src 'none'", "worker-src 'none'", "object-src 'none'",
].join('; ');

function installCanvasClock(
  channel: string, fps: number, count: number, maxPixels: number,
  captureDocument?: (width: number, height: number, canvas2d: WeakSet<HTMLCanvasElement>) => Promise<ImageBitmap>,
) {
  const callbacks = new Map<number, FrameRequestCallback>();
  const timers = new Map<number, { invoke: () => void; at: number; interval: number }>();
  const epoch = 1577836800000;
  let time = 0;
  let next = 1;
  let seed = 0x1e0f5a7d;
  let error = '';
  let last = -1;
  let capturing = false;
  let connected = false;
  window.requestAnimationFrame = (callback) => {
    const id = next++;
    callbacks.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (id) => { callbacks.delete(id); };
  const animationBirth = new WeakMap<Animation, number>();
  if (captureDocument) {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      animationBirth.set(animation, time);
      animation.pause();
      animation.currentTime = 0;
      return animation;
    };
  }
  function freezeAnimations() {
    if (!captureDocument) return;
    // Flush computed styles so CSS transitions created by script are discovered now.
    void document.documentElement.offsetWidth;
    for (const animation of document.getAnimations()) {
      const birth = animationBirth.get(animation) ?? time;
      animationBirth.set(animation, birth);
      animation.pause();
      animation.currentTime = time - birth;
    }
    for (const svg of document.querySelectorAll('svg')) {
      if (svg instanceof SVGSVGElement) {
        svg.pauseAnimations();
        svg.setCurrentTime(time / 1000);
      }
    }
  }
  const nativeDate = Date;
  const date = new Proxy(nativeDate, {
    apply: () => new nativeDate(epoch + time).toString(),
    construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [epoch + time], newTarget),
    get: (target, key, receiver) => key === 'now' ? () => epoch + time : Reflect.get(target, key, receiver),
  });
  window.Date = date;
  function timer(handler: TimerHandler, delay: number, repeat: boolean, args: unknown[]) {
    if (typeof handler !== 'function') throw Error('Timer HTML membutuhkan fungsi.');
    if (timers.size >= 256) throw Error('Terlalu banyak timer HTML aktif.');
    const id = next++;
    const period = Math.max(repeat ? 1 : 0, Number(delay) || 0);
    timers.set(id, { invoke: () => Reflect.apply(handler, window, args), at: time + period, interval: repeat ? period : 0 });
    return id;
  }
  const browser: Window = window;
  browser.setTimeout = (handler, delay = 0, ...args: unknown[]) => timer(handler, delay, false, args);
  browser.setInterval = (handler, delay = 0, ...args: unknown[]) => timer(handler, delay, true, args);
  browser.clearTimeout = browser.clearInterval = (id) => { if (id !== undefined) timers.delete(id); };
  // Preserve timer order and run microtasks at each virtual timestamp.
  async function flushTimers(target: number) {
    for (let calls = 0; ; calls++) {
      let due: { id: number; timer: { invoke: () => void; at: number; interval: number } } | undefined;
      for (const [id, timer] of timers) {
        if (timer.at <= target && (!due || timer.at < due.timer.at || (timer.at === due.timer.at && id < due.id))) {
          due = { id, timer };
        }
      }
      if (!due) return;
      if (calls >= 2000) throw Error('Timer HTML melebihi batas per frame.');
      time = due.timer.at;
      if (due.timer.interval) due.timer.at += due.timer.interval;
      else timers.delete(due.id);
      freezeAnimations();
      due.timer.invoke();
      await Promise.resolve();
      freezeAnimations();
    }
  }
  Object.defineProperty(performance, 'now', { value: () => time });
  Math.random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };

  const canvas2d = new WeakSet<HTMLCanvasElement>();
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, attributes?: object) {
    const options = ['webgl', 'webgl2', 'experimental-webgl'].includes(kind)
      ? { ...attributes, preserveDrawingBuffer: true }
      : attributes;
    const context = Reflect.apply(getContext, this, [kind, options]);
    if (kind === '2d' && context) canvas2d.add(this);
    return context;
  } as typeof getContext;
  Object.defineProperty(window, 'devicePixelRatio', { value: 1 });
  window.addEventListener('error', (event) => { error = event.message || 'Skrip HTML gagal.'; });
  window.addEventListener('webglcontextlost', () => { error = 'Konteks WebGL terputus.'; }, true);
  window.addEventListener('unhandledrejection', () => { error = 'Skrip HTML gagal menjalankan tugas asinkron.'; });

  function captureCanvas() {
    const canvases = document.querySelectorAll('canvas');
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-export]') ??
      (canvases.length === 1 ? canvases[0] : null);
    if (!canvas) throw Error('Gunakan satu canvas, tandai data-export, atau pilih Dokumen HTML.');
    if (!canvas.width || !canvas.height || canvas.width * canvas.height > maxPixels)
      throw Error('Ukuran canvas sumber melebihi 2.073.600 piksel.');
    return createImageBitmap(canvas);
  }

  window.addEventListener('message', (event) => {
    if (connected || event.source !== parent || event.data !== channel || event.ports.length !== 1) return;
    connected = true;
    const port = event.ports[0];
    port.onmessage = async ({ data }) => {
      if (capturing || !Number.isInteger(data) || data !== last + 1 || data >= count) return;
      capturing = true;
      try {
        if (error) throw Error(error);
        if (data === 0) freezeAnimations();
        const target = data * 1000 / fps;
        await flushTimers(target);
        time = target;
        const batch = Array.from(callbacks.values());
        callbacks.clear();
        for (const draw of batch) draw(time);
        await Promise.resolve();
        if (error) throw Error(error);
        freezeAnimations();
        const bitmap = await (captureDocument ? captureDocument(innerWidth, innerHeight, canvas2d) : captureCanvas());
        last = data;
        port.postMessage({ index: data, bitmap }, [bitmap]);
      } catch (failure) {
        port.postMessage({ index: data, error: String(failure).slice(0, 240) });
      } finally {
        capturing = false;
      }
    };
  });
}

function sandboxDocument(source: string, fps: number, count: number, mode: CaptureMode) {
  if (!/^\s*(?:<!doctype\s+html\s*>\s*)?<html(?:\s|>)/i.test(source) ||
      new TextEncoder().encode(source).length > MAX_HTML_BYTES)
    throw Error('Gunakan dokumen HTML lengkap dengan ukuran maksimal 200 KB.');
  // A detached template is inert, including its fetchable elements. Its contents
  // are serialized into the iframe only. No user nodes reach the app document.
  const template = document.createElement('template');
  template.innerHTML = source;
  if (template.content.querySelector('base, meta[http-equiv], iframe, frame, frameset, object, embed, audio, video, link, script[src], script[type=module], script[type=importmap]'))
    throw Error('Gunakan HTML mandiri dengan skrip inline. Modul eksternal, iframe, dan media tidak didukung.');
  const capture = mode === 'document' ? `(${installDomCapture.toString()})(${MAX_SOURCE_PIXELS})` : 'undefined';
  const bootstrap = `(${installCanvasClock.toString()})(${JSON.stringify(CHANNEL)},${fps},${count},${MAX_SOURCE_PIXELS},${capture});`;
  // Keep html/body attributes and head styles by passing the original document
  // to the frame parser after the app's CSP and clock have been installed.
  const html = source.replace(/^\s*(?:<!doctype\s+html\s*>\s*)?/i, '');
  return `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<script>${bootstrap}</script>${html}`;
}

export async function withCanvasScene<T>(
  source: string,
  view: HTMLCanvasElement,
  signal: AbortSignal,
  fps: (typeof HTML_VIDEO_FPS)[number],
  count: number,
  mode: CaptureMode,
  use: (capture: (index: number) => Promise<void>) => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  if (!HTML_VIDEO_FPS.includes(fps) || !Number.isInteger(count) || count < 1 || count > 720)
    throw Error('Jumlah frame atau FPS HTML tidak valid.');
  const scene = sandboxDocument(source, fps, count, mode);
  const context = view.getContext('2d', { alpha: false });
  if (!context) throw Error('Kanvas pratinjau tidak tersedia.');
  const frame = document.createElement('iframe');
  frame.sandbox.add('allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-10000px;top:0;border:0;width:${view.width}px;height:${view.height}px;pointer-events:none`;
  frame.srcdoc = scene;

  const { port1, port2 } = new MessageChannel();
  let fail: (reason: unknown) => void = () => {};
  const abort = () => fail(signal.reason);
  // Load and capture are sequential. Each stage has its own deadline and abort.
  function wait<R>(start: (resolve: (value: R) => void) => void) {
    signal.throwIfAborted();
    return new Promise<R>((resolve, reject) => {
      const timer = window.setTimeout(() => fail(Error('Sandbox tidak menyelesaikan frame tepat waktu.')), 8000);
      fail = (reason) => {
        window.clearTimeout(timer);
        reject(reason);
      };
      start((value) => {
        window.clearTimeout(timer);
        resolve(value);
      });
    });
  }

  signal.addEventListener('abort', abort);
  try {
    await wait<void>((resolve) => {
      frame.onload = () => {
        // End a session if its document navigates after initialization.
        frame.onload = () => { frame.remove(); fail(Error('Dokumen sandbox mencoba berpindah halaman.')); };
        resolve();
      };
      document.body.append(frame);
    });
    frame.contentWindow?.postMessage(CHANNEL, '*', [port2]);
    return await use(async (index) => {
      const bitmap = await wait<ImageBitmap>((resolve) => {
        port1.onmessage = ({ data }) => {
          if (data?.index !== index || !(data.bitmap instanceof ImageBitmap)) {
            if (data?.bitmap instanceof ImageBitmap) data.bitmap.close();
            fail(Error(typeof data?.error === 'string' ? data.error.slice(0, 240) : 'Frame sandbox tidak valid.'));
            return;
          }
          if (!data.bitmap.width || !data.bitmap.height || data.bitmap.width * data.bitmap.height > MAX_SOURCE_PIXELS) {
            data.bitmap.close();
            fail(Error('Ukuran frame sandbox tidak valid.'));
            return;
          }
          // Drop unsolicited messages until the next capture request.
          port1.onmessage = ({ data: extra }) => {
            if (extra?.bitmap instanceof ImageBitmap) extra.bitmap.close();
          };
          resolve(data.bitmap);
        };
        port1.postMessage(index);
      });
      try {
        signal.throwIfAborted();
        const scale = Math.min(view.width / bitmap.width, view.height / bitmap.height);
        const width = bitmap.width * scale;
        const height = bitmap.height * scale;
        context.fillStyle = '#000';
        context.fillRect(0, 0, view.width, view.height);
        context.drawImage(bitmap, (view.width - width) / 2, (view.height - height) / 2, width, height);
      } finally {
        bitmap.close();
      }
    });
  } finally {
    signal.removeEventListener('abort', abort);
    port1.close();
    frame.remove();
  }
}
