import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Brush, Download, Eraser, Hand, ImagePlus, Redo2, RotateCcw, ScanLine, Undo2 } from 'lucide-react';
import { save } from '../shared/Local';
import type { Command, Reply } from './worker';
import { claimEditorTransfer } from './transfer';
import { ImageZoom, useImagePreview } from '../shared/image-preview';
import '../shared/image-workspace.css';
import './styles.css';

const MODES = [
  { value: 'wand', label: 'Hapus area sewarna', Icon: ScanLine },
  { value: 'erase', label: 'Kuas hapus', Icon: Eraser },
  { value: 'restore', label: 'Kuas pulihkan', Icon: Brush },
] as const;

export default function Editor() {
  const canvas = useRef<HTMLCanvasElement>(null),
    picker = useRef<HTMLInputElement>(null),
    worker = useRef<Worker | null>(null),
    pointer = useRef<number | undefined>(undefined),
    pending = useRef(0),
    queued = useRef<Extract<Command, { op: 'stroke' }>['points']>([]),
    frame = useRef(0);
  const [history, update] = useState<{ undo: number; redo: number }>(),
    [mode, choose] = useState<(typeof MODES)[number]['value']>('wand'),
    [size, resize] = useState(24),
    [hardness, adjust] = useState(80),
    [tolerance, limit] = useState(20),
    [edge, shrink] = useState(1);
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [fileName, setFileName] = useState(''),
    [dimensions, setDimensions] = useState<{ width: number; height: number }>(),
    [moving, setMoving] = useState(false);
  const viewport = useImagePreview(Boolean(history) && moving);

  function clearStroke() {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    queued.current = [];
  }
  useEffect(
    () => () => {
      clearStroke();
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  function post(m: Command) {
    if (!worker.current) return;
    pending.current++;
    wait(true);
    worker.current.postMessage(m, m.op === 'init' ? [m.bitmap, ...(m.result ? [m.result] : [])] : []);
  }
  useEffect(() => {
    // Strict Mode replays effects. Claim the one-shot transfer on the settled mount.
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted) return;
      const transfer = claimEditorTransfer();
      if (transfer) void open(transfer.source, transfer.result);
    });
    return () => { mounted = false; };
  }, []);
  async function open(file: File, cutout?: Blob) {
    worker.current?.terminate();
    worker.current = null;
    clearStroke();
    viewport.fit();
    setMoving(false);
    setDimensions(undefined);
    update(undefined);
    pending.current = 0;
    pointer.current = undefined;
    fail('');
    setFileName('');
    let w: Worker;
    try {
      w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    } catch {
      wait(false);
      fail('Editor tidak dapat memulai pemrosesan lokal.');
      return;
    }
    worker.current = w;
    wait(true);
    function failed() {
      if (w !== worker.current) return;
      w.terminate();
      worker.current = null;
      wait(false);
      update(undefined);
      setFileName('');
      setDimensions(undefined);
      clearStroke();
      pointer.current = undefined;
      fail('Pilih JPG, PNG, atau WebP hingga 3 MP dan 15 MB.');
    }
    w.onerror = failed;
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (w !== worker.current) return;
      if ('error' in data) return failed();
      const p = data.patch;
      if (p)
        canvas.current?.getContext('2d')?.putImageData(new ImageData(p.data, p.width, p.height), p.x, p.y);
      update(data.history);
      wait(--pending.current > 0);
    };
    let bitmap: ImageBitmap | undefined;
    let result: ImageBitmap | undefined;
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 15 * 1024 ** 2)
        return failed();
      bitmap = await createImageBitmap(file);
      const target = canvas.current;
      if (w !== worker.current || !target || bitmap.width * bitmap.height > 3000000) {
        return failed();
      }
      if (cutout) {
        result = await createImageBitmap(cutout);
        if (w !== worker.current || result.width !== bitmap.width || result.height !== bitmap.height)
          return failed();
      }
      target.width = bitmap.width;
      target.height = bitmap.height;
      setFileName(file.name);
      setDimensions({ width: bitmap.width, height: bitmap.height });
      post({ op: 'init', bitmap, result });
      bitmap = result = undefined;
    } catch {
      failed();
    } finally {
      bitmap?.close();
      result?.close();
    }
  }
  function flushStroke() {
    const points = queued.current;
    clearStroke();
    if (points.length) post({
      op: 'stroke', points,
      options: { mode, radius: size / 2, hardness: hardness / 100 },
    });
  }

  function draw(e: PointerEvent<HTMLCanvasElement>) {
    const target = e.currentTarget;
    const box = target.getBoundingClientRect();
    const x = ((e.clientX - box.left) * target.width) / box.width;
    const y = ((e.clientY - box.top) * target.height) / box.height;
    if (mode === 'wand') {
      post({ op: 'wand', x, y, tolerance });
      return;
    }
    queued.current.push({ x, y });
    if (queued.current.length >= 256) flushStroke();
    else if (!frame.current) frame.current = requestAnimationFrame(flushStroke);
  }

  function end(e: PointerEvent<HTMLCanvasElement>) {
    if (e.pointerId !== pointer.current) return;
    pointer.current = undefined;
    if (mode === 'wand') {
      if (e.type === 'pointerup') draw(e);
      return;
    }
    if (e.type === 'pointerup') {
      flushStroke();
      post({ op: 'end' });
    } else {
      clearStroke();
      post({ op: 'rollback' });
    }
  }
  return (
    <section className="local-tool route-card vision-glass image-workspace remove-bg-editor">
      <h2 className="sr-only">Editor latar</h2>
      <input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void open(file);
          e.target.value = '';
        }}
      />
      <div className="image-workspace-stage">
        <div ref={viewport.viewport} {...viewport.handlers}
          className={'image-workspace-canvas editor-stage' + (moving && history ? ' is-pannable' : '')}>
          {!history && (busy
            ? <p role="status" className="image-workspace-feedback">Memuat gambar…</p>
            : <button type="button" className="image-workspace-upload" onClick={() => picker.current?.click()}>
              <ImagePlus size={27} aria-hidden="true" /> <span>Pilih gambar</span><small>JPG, PNG, WebP · Maks. 3 MP</small>
            </button>)}
          <div className="editor-document" hidden={!history}
            style={{ width: dimensions ? 'min(100%, calc(var(--workspace-height) * ' + dimensions.width / dimensions.height + '))' : undefined,
              ...viewport.style }}>
            <canvas ref={canvas} aria-label="Kanvas gambar" className={moving ? 'editor-pan' : ''}
              onPointerDown={(e) => {
                if (moving || e.button !== 0) return;
                if (!e.isPrimary && e.pointerType === 'touch') {
                  if (pointer.current !== undefined) {
                    pointer.current = undefined;
                    clearStroke();
                    if (mode !== 'wand') post({ op: 'rollback' });
                  }
                  return;
                }
                if (busy || pointer.current !== undefined) return;
                pointer.current = e.pointerId;
                e.currentTarget.setPointerCapture(e.pointerId);
                if (mode !== 'wand') {
                  post({ op: 'begin' });
                  draw(e);
                }
              }}
              onPointerMove={(e) => { if (!moving && mode !== 'wand' && pointer.current === e.pointerId) draw(e); }}
              onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}/>
          </div>
        </div>
        {history && dimensions && <div className="image-workspace-meta">
          <span>{dimensions.width} × {dimensions.height} px</span>
        </div>}
      </div>
      {fileName && <div className="image-workspace-header">
        <p className="image-workspace-file" title={fileName}>{fileName}</p>
        <button type="button" disabled={busy} onClick={() => picker.current?.click()}>
          <ImagePlus size={18} aria-hidden="true" /> Ganti gambar
        </button>
      </div>}
      {history && <div className="editor-toolbar">
        <ImageZoom preview={viewport}/>
        <button type="button" disabled={busy} aria-pressed={moving} onClick={() => setMoving(!moving)}>
          <Hand size={18} aria-hidden="true" /> Geser kanvas
        </button>
      </div>}
      {error && <p role="alert">{error}</p>}
      <fieldset>
        <legend>Alat</legend>
        <div className="editor-options">
          {MODES.map(({value, label, Icon}) => (
            <button key={value} type="button" aria-pressed={mode === value} disabled={busy} onClick={() => {choose(value);setMoving(false);}}>
              <Icon size={17} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </fieldset>
      {mode === 'wand' ? (
        <label>
          Toleransi {tolerance}
          <input aria-label="Toleransi" type="range" disabled={busy} value={tolerance} onChange={(e) => limit(+e.target.value)} />
        </label>
      ) : (
        <>
          <label>
            Diameter {size} px
            <input aria-label="Diameter" type="range" disabled={busy} min="2" max="160" value={size} onChange={(e) => resize(+e.target.value)} />
          </label>
          <label>
            Kekerasan {hardness}%
            <input aria-label="Kekerasan" type="range" disabled={busy} value={hardness} onChange={(e) => adjust(+e.target.value)} />
          </label>
        </>
      )}
      <fieldset disabled={!history || busy || pointer.current !== undefined}>
        <div className="pair">
          <fieldset>
            <legend>Tepi</legend>
            <div className="editor-edge-options">
              {[1, 2, 3].map((n) => (
                <button key={n} type="button" aria-pressed={edge === n} onClick={() => shrink(n)}>
                  {n} px
                </button>
              ))}
            </div>
          </fieldset>
          <button onClick={() => post({ op: 'refine', radius: edge })}>Rapikan tepi</button>
          <button disabled={!history?.undo} onClick={() => post({ op: 'undo' })}>
            <Undo2 size={18} aria-hidden="true" /> Urungkan
          </button>
          <button disabled={!history?.redo} onClick={() => post({ op: 'redo' })}>
            <Redo2 size={18} aria-hidden="true" /> Ulangi
          </button>
        </div>
        <button onClick={() => post({ op: 'reset' })}><RotateCcw size={18} aria-hidden="true" /> Pulihkan gambar</button>
        <button
          className="image-workspace-primary"
          onClick={() =>
            canvas.current?.toBlob((b) => (b ? save(b, 'lunar.png') : fail('Gagal membuat PNG.')))
          }
        >
          <Download size={18} aria-hidden="true" /> Unduh PNG
        </button>
      </fieldset>
    </section>
  );
}
