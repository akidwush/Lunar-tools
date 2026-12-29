import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Download, ImagePlus } from 'lucide-react';
import { save } from '../shared/Local';
import type { Command, Reply } from './worker';
import { claimEditorTransfer } from './transfer';
import '../shared/image-workspace.css';
import './styles.css';

const MODES = [
  { value: 'wand', label: 'Hapus area sewarna' },
  { value: 'erase', label: 'Kuas hapus' },
  { value: 'restore', label: 'Kuas pulihkan' },
] as const;

export default function Editor() {
  const canvas = useRef<HTMLCanvasElement>(null),
    picker = useRef<HTMLInputElement>(null),
    worker = useRef<Worker | null>(null),
    pointer = useRef<number | undefined>(undefined),
    pending = useRef(0);
  const [history, update] = useState<{ undo: number; redo: number }>(),
    [mode, choose] = useState<(typeof MODES)[number]['value']>('wand'),
    [size, resize] = useState(24),
    [hardness, adjust] = useState(80),
    [tolerance, limit] = useState(20),
    [edge, shrink] = useState(1);
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [fileName, setFileName] = useState('');
  useEffect(
    () => () => {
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
    update(undefined);
    pending.current = 0;
    pointer.current = undefined;
    fail('');
    setFileName('');
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    wait(true);
    function failed() {
      if (w !== worker.current) return;
      w.terminate();
      worker.current = null;
      wait(false);
      update(undefined);
      setFileName('');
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
      post({ op: 'init', bitmap, result });
      bitmap = result = undefined;
    } catch {
      failed();
    } finally {
      bitmap?.close();
      result?.close();
    }
  }
  function draw(e: PointerEvent<HTMLCanvasElement>) {
    const target = e.currentTarget,
      box = target.getBoundingClientRect();
    const x = ((e.clientX - box.left) * target.width) / box.width,
      y = ((e.clientY - box.top) * target.height) / box.height;
    if (mode === 'wand') post({ op: 'wand', x, y, tolerance });
    else
      post({
        op: 'stroke',
        points: [{ x, y }],
        options: { mode, radius: size / 2, hardness: hardness / 100 },
      });
  }
  function end(e: PointerEvent<HTMLCanvasElement>) {
    if (e.pointerId !== pointer.current) return;
    pointer.current = undefined;
    post({ op: e.type === 'pointerup' ? 'end' : 'rollback' });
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
      <div className="image-workspace-header">
        <button type="button" onClick={() => picker.current?.click()}>
          <ImagePlus size={18} aria-hidden="true" />
          {fileName ? 'Ganti gambar' : 'Pilih gambar'}
        </button>
        <p className="image-workspace-file" title={fileName || undefined}>{fileName || 'JPG, PNG, WebP · Maks. 3 MP'}</p>
      </div>
      <canvas
        hidden={!history}
        ref={canvas}
        aria-label="Kanvas gambar"
        style={{
          width: '100%',
          touchAction: 'none',
          cursor: 'crosshair',
          background: 'repeating-conic-gradient(#463951 0 25%,#2b2435 0 50%) 0/20px 20px',
        }}
        onPointerDown={(e) => {
          if (pointer.current !== undefined || e.button !== 0) return;
          if (mode !== 'wand') {
            pointer.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            post({ op: 'begin' });
          }
          draw(e);
        }}
        onPointerMove={(e) => {
          if (pointer.current === e.pointerId) draw(e);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      />
      {error && <p role="alert">{error}</p>}
      <fieldset>
        <legend>Alat</legend>
        <div className="editor-options">
          {MODES.map((tool) => (
            <button key={tool.value} type="button" aria-pressed={mode === tool.value} onClick={() => choose(tool.value)}>
              {tool.label}
            </button>
          ))}
        </div>
      </fieldset>
      {mode === 'wand' ? (
        <label>
          Toleransi {tolerance}
          <input type="range" value={tolerance} onChange={(e) => limit(+e.target.value)} />
        </label>
      ) : (
        <>
          <label>
            Diameter {size} px
            <input type="range" min="2" max="160" value={size} onChange={(e) => resize(+e.target.value)} />
          </label>
          <label>
            Kekerasan {hardness}%
            <input type="range" value={hardness} onChange={(e) => adjust(+e.target.value)} />
          </label>
        </>
      )}
      <fieldset disabled={!history || busy || pointer.current !== undefined}>
        <div className="pair">
          <fieldset>
            <legend>Tepi</legend>
            <div className="editor-options">
              {[1, 2, 3].map((n) => (
                <button key={n} type="button" aria-pressed={edge === n} onClick={() => shrink(n)}>
                  {n} px
                </button>
              ))}
            </div>
          </fieldset>
          <button onClick={() => post({ op: 'refine', radius: edge })}>Rapikan tepi</button>
          <button disabled={!history?.undo} onClick={() => post({ op: 'undo' })}>
            Urungkan
          </button>
          <button disabled={!history?.redo} onClick={() => post({ op: 'redo' })}>
            Ulangi
          </button>
        </div>
        <button onClick={() => post({ op: 'reset' })}>Pulihkan gambar</button>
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
