import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useRef, useState } from 'react';
import { Studio, save, useUrl } from '../shared/Local';
import { checkImage, IMAGE_ERROR } from './image';
import type { Mask, Point } from './mask';
import type { Command, Reply } from './worker';
import workerUrl from './worker.ts?worker&url';
import { usePinchZoom } from './usePinchZoom';
import './styles.css';

type Size = { width: number; height: number };
type Output = Extract<Reply, { stage: 'output' }>;
type Busy = 'image' | 'model' | 'mask' | 'output';
const statuses: Record<Busy, string> = {
  image: 'Membuka gambar…', model: 'Memuat model lokal…', mask: 'Memilih objek…', output: 'Membuat PNG…',
};
const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const center = { x: 0.5, y: 0.5 };
const clamp = (n: number) => Math.min(1, Math.max(0, n));

function MaskPreview({ mask }: { mask?: Mask }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !mask) return;
    const frame = ctx.createImageData(mask.width, mask.height);
    for (let i = 0; i < mask.alpha.length; i++) {
      if (!mask.alpha[i]) continue;
      const offset = i * 4;
      frame.data[offset] = 255;
      frame.data[offset + 1] = 255;
      frame.data[offset + 2] = 255;
      frame.data[offset + 3] = 118;
    }
    ctx.putImageData(frame, 0, 0);
  }, [mask]);
  return mask && <canvas aria-hidden="true" ref={canvas} width={mask.width} height={mask.height} />;
}

export default function SmartCutout() {
  const [file, setFile] = useState<File>();
  const [size, setSize] = useState<Size>();
  const [points, setPoints] = useState<Point[]>([]);
  const [mask, setMask] = useState<Mask>();
  const [result, setResult] = useState<Output>();
  const [busy, setBusy] = useState<Busy>();
  const [kind, setKind] = useState<Point['kind']>('add');
  const [crop, setCrop] = useState(false);
  const [soft, setSoft] = useState(true);
  const [cursor, setCursor] = useState(center);
  const [error, setError] = useState('');
  const sourceUrl = useUrl(file);
  const resultUrl = useUrl(result?.cutout);
  const { viewport, stage, zoom, setZoom } = usePinchZoom(Boolean(size && sourceUrl));
  const actor = useRef<Worker | null>(null);
  const entry = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const selection = useRef(0);
  const nextPoints = useRef<Point[]>([]);

  function terminate() {
    selection.current++;
    clearTimeout(timer.current);
    actor.current?.terminate();
    actor.current = null;
    if (entry.current) URL.revokeObjectURL(entry.current);
    entry.current = undefined;
  }
  useEffect(() => terminate, []);

  function reset() {
    terminate();
    setFile(undefined);
    setSize(undefined);
    setMask(undefined);
    setPoints([]);
    setResult(undefined);
    setBusy(undefined);
    setZoom(1);
    setCursor(center);
    setKind('add');
  }

  function send(command: Command, status: Busy) {
    const current = actor.current;
    if (!current) return;
    setBusy(status);
    setError('');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (actor.current !== current) return;
      reset();
      setError('Proses terlalu lama. Coba lagi dengan gambar lain.');
    }, command.op === 'open' ? 60_000 : 30_000);
    current.postMessage(command);
  }

  async function open(input: File) {
    reset();
    setBusy('image');
    setError('');
    const generation = selection.current;
    try {
      await checkImage(input);
      if (generation !== selection.current) return;
      // MediaPipe's stock Emscripten loader calls importScripts in a dedicated worker.
      const moduleUrl = new URL(workerUrl, location.href).href;
      const code = 'import(' + JSON.stringify(moduleUrl) +
        ').then(() => postMessage({ stage: "boot" }), () => { throw Error("Worker segmentasi gagal dimuat."); });';
      entry.current = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const worker = new Worker(entry.current);
      actor.current = worker;
      setFile(input);
      let ready = false;
      worker.onerror = () => {
        if (actor.current !== worker) return;
        reset();
        setError('Worker segmentasi gagal dimuat.');
      };
      const lowMemory = 'deviceMemory' in navigator && typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 3;
      worker.onmessage = ({ data }: MessageEvent<Reply | { stage: 'boot' }>) => {
        if (actor.current !== worker) return;
        if (data.stage === 'boot') {
          if (entry.current) URL.revokeObjectURL(entry.current);
          entry.current = undefined;
          send({ op: 'open', file: input, lowMemory }, 'image');
          return;
        }
        if (data.stage === 'image') { setSize(data); setBusy('model'); return; }
        clearTimeout(timer.current);
        setBusy(undefined);
        switch (data.stage) {
          case 'ready': ready = true; break;
          case 'mask': setMask(data.mask); setPoints(nextPoints.current); break;
          case 'output': setResult(data); break;
          case 'error':
            if (!ready) reset();
            setError(data.message);
            break;
        }
      };
      timer.current = setTimeout(() => {
        if (actor.current !== worker) return;
        reset();
        setError('Worker segmentasi terlalu lama dimuat.');
      }, 30_000);
    } catch {
      if (generation === selection.current) {
        reset();
        setError(IMAGE_ERROR);
      }
    }
  }

  function updatePoints(next: Point[]) {
    setResult(undefined);
    nextPoints.current = next;
    send({ op: 'select', points: next }, 'mask');
  }

  function choose(point: { x: number; y: number }) {
    if (busy || !actor.current) return;
    if (points.length >= 8) return setError('Gunakan maksimal 8 titik.');
    if (kind === 'remove' && !points.some((item) => item.kind === 'add')) return setError('Tambahkan titik objek terlebih dahulu.');
    updatePoints([...points, { ...point, kind }]);
  }

  const filename = (file?.name ?? 'lunar').replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]/gi, '-').slice(0, 70) || 'lunar';
  return (
    <Studio title="Smart Cutout">
      <label>JPG, PNG, WebP · 20 MiB
        <ToolFileInput accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const input = event.target.files?.[0];
          event.target.value = '';
          if (input) void open(input);
        }} />
      </label>
      {size && sourceUrl && <>
        <div className="smart-cutout-viewport" ref={viewport}>
          <button type="button" ref={stage} className="smart-cutout-stage" data-no-interaction-motion aria-label="Pilih objek pada gambar" disabled={Boolean(busy)}
            style={{ width: 'min(' + zoom * 100 + '%, calc(var(--cutout-height) * ' + zoom * size.width / size.height + '))', aspectRatio: size.width + '/' + size.height }}
            onClick={(event) => {
              if (!event.detail) return choose(cursor);
              const rect = event.currentTarget.getBoundingClientRect();
              choose({ x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) });
            }}
            onKeyDown={(event) => {
              const delta = directions[event.key];
              if (!delta) return;
              event.preventDefault();
              setCursor({ x: clamp(cursor.x + 0.025 * delta[0]), y: clamp(cursor.y + 0.025 * delta[1]) });
            }}>
            <img src={sourceUrl} alt="Gambar sumber" draggable={false} />
            <MaskPreview mask={mask} />
            {points.map((point, i) => <span key={i} aria-hidden="true" className={point.kind}
              style={{ left: point.x * 100 + '%', top: point.y * 100 + '%' }}>{point.kind === 'add' ? '+' : '−'}</span>)}
            <span className="smart-cutout-cursor" aria-hidden="true"
              style={{ left: cursor.x * 100 + '%', top: cursor.y * 100 + '%' }}>+</span>
          </button>
        </div>
        <label>Zoom {Math.round(zoom * 100)}%
          <input type="range" min="1" max="4" step="any" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} />
        </label>
        <div className="pair">
          <button type="button" aria-pressed={kind === 'add'} onClick={() => setKind('add')}>Tambah titik</button>
          <button type="button" aria-pressed={kind === 'remove'} onClick={() => setKind('remove')}>Kurangi titik</button>
          <button type="button" disabled={!points.length || Boolean(busy)} onClick={() => updatePoints(points.slice(0, -1))}>Urungkan titik</button>
          <button type="button" disabled={!points.length || Boolean(busy)} onClick={() => updatePoints([])}>Hapus titik</button>
        </div>
        <fieldset disabled={Boolean(busy)} className="pair">
          <label>Tepi
            <LunarSelect value={soft ? 'soft' : 'sharp'} onValueChange={selectedValue => { setSoft(selectedValue === 'soft'); setResult(undefined); }}>
              <LunarOption value="soft">Lembut</LunarOption><LunarOption value="sharp">Tajam</LunarOption>
            </LunarSelect>
          </label>
          <label className="check"><input type="checkbox" checked={crop} onChange={(event) => { setCrop(event.target.checked); setResult(undefined); }} />Potong ke objek</label>
        </fieldset>
        <button className="primary" disabled={!mask || Boolean(busy)} onClick={() => send({ op: 'export', crop, soft }, 'output')}>Buat PNG</button>
      </>}
      {busy && <><p role="status">{statuses[busy]}</p><button onClick={() => { reset(); setError(''); }}>Batalkan</button></>}
      {error && <p role="alert">{error}</p>}
      {result && resultUrl && <>
        <img className="smart-cutout-output" src={resultUrl} alt="Hasil potong objek" />
        <p>{result.width} × {result.height} px</p>
        <div className="pair">
          <button onClick={() => save(result.cutout, filename + '-cutout.png')}>Unduh PNG</button>
          <button onClick={() => save(result.mask, filename + '-mask.png')}>Unduh mask</button>
        </div>
      </>}
    </Studio>
  );
}
