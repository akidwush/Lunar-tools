import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Studio, useUrl } from '../shared/Local';
import type { Update, Metadata, Options } from './engine';
import CompositePreview from './CompositePreview';

const FALLBACK_MAX_FILE = 8 * 1024 ** 2;

function Thumbnail({ blob }: { blob?: Blob }) {
  const url = useUrl(blob);
  return <span aria-hidden="true">{url && <img alt="" width="40" height="40" src={url} />}</span>;
}
export default function Layers() {
  const [file, load] = useState<File>(),
    [layers, list] = useState<Metadata[]>([]),
    [thumbs, preview] = useState<Record<number, Blob>>({});
  const [failures, recordFailures] = useState<Extract<Update, { type: 'layer-error' }>['failure'][]>([]);
  const [indices, choose] = useState<number[]>([]),
    [full, canvas] = useState(false),
    [documentSize, dimensions] = useState<{ width: number; height: number; depth: number }>();
  const [previewHidden, hideInPreview] = useState<ReadonlySet<number>>(() => new Set());
  const [progress, tell] = useState<number>(),
    [error, fail] = useState(''),
    [zip, output] = useState<Blob>();
  const url = useUrl(zip),
    job = useRef<{ worker?: Worker } | null>(null);
  const busy = progress !== undefined;
  const failedIndices = new Set(failures.map(({ index }) => index));
  const available = layers.filter(({ index }) => !failedIndices.has(index));
  const selectedCount = indices.filter((index) => !failedIndices.has(index)).length;
  const visible = available.filter(({ index }) => !previewHidden.has(index));
  function release() {
    const previous = job.current;
    job.current = null;
    previous?.worker?.terminate();
  }
  function stop() {
    release();
    tell(undefined);
  }
  useEffect(() => release, []);
  function clearFile() {
    stop();
    load(undefined);
    list([]);
    preview({});
    recordFailures([]);
    choose([]);
    dimensions(undefined);
    hideInPreview(new Set());
    fail('');
    output(undefined);
  }
  function start(file: File, inspect: boolean) {
    if (inspect) clearFile();
    else {
      stop();
      fail('');
      output(undefined);
    }
    if (file.size > 64 * 1024 ** 2) return fail('PSD melebihi batas 64 MiB.');
    const operation: { worker?: Worker } = {};
    job.current = operation;
    tell(0);
    const active = () => job.current === operation;
    const options: Options = { preview: inspect, snapshot: inspect, full, indices: [...new Set([...indices, ...failedIndices])] };
    function receive(data: Update) {
      if (!active()) return;
      switch (data.type) {
        case 'info': {
          const rows = data.layers.filter((l) => l.pixel).reverse();
          list(rows);
          choose(rows.map((l) => l.index));
          dimensions({ width: data.width, height: data.height, depth: data.depth });
          hideInPreview(new Set(rows.filter((layer) => layer.effectiveHidden).map((layer) => layer.index)));
          break;
        }
        case 'thumbnail':
          preview((old) => ({ ...old, [data.index]: data.blob }));
          break;
        case 'snapshot':
          load(new File([data.bytes], file.name, { type: file.type, lastModified: file.lastModified }));
          break;
        case 'progress':
          tell(data.done / data.total);
          break;
        case 'layer-error':
          recordFailures((old) => [...old.filter(({ index }) => index !== data.failure.index), data.failure]);
          break;
        case 'error':
          stop();
          fail(data.message);
          break;
        case 'done':
          stop();
          output(data.blob);
      }
    };
    async function fallback() {
      if (file.size > FALLBACK_MAX_FILE) {
        receive({ type: 'error', message: 'Browser tanpa Worker mendukung PSD hingga 8 MiB.' });
        return;
      }
      try {
        const { runJob } = await import('./engine');
        if (!active()) return;
        const blob = await runJob(file, { ...options, fallback: true }, receive, active);
        receive({ type: 'done', blob });
      } catch (error) {
        receive({ type: 'error', message: error instanceof Error ? error.message : 'Gagal memproses PSD.' });
      }
    }
    if (typeof Worker === 'function') {
      try {
        const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        operation.worker = worker;
        let started = false;
        worker.onmessage = ({ data }: MessageEvent<Update>) => {
          started = true;
          receive(data);
        };
        worker.onerror = (event) => {
          event.preventDefault();
          if (!active()) return;
          worker.terminate();
          operation.worker = undefined;
          if (started) receive({ type: 'error', message: 'Worker PSD berhenti sebelum proses selesai.' });
          else void fallback();
        };
        worker.postMessage({ file, options });
        return;
      } catch {
        operation.worker?.terminate();
        operation.worker = undefined;
      }
    }
    void fallback();
  }
  function select(next: number[]) {
    output(undefined);
    fail('');
    choose(next);
  }
  return (
    <Studio title="Anime Layer Splitter">
      <label>
        PSD RGB 8/16-bit · 64 MiB
        <ToolFileInput
          accept=".psd"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) start(f, true);
            e.target.value = '';
          }}
        />
      </label>
      {file && <button type="button" onClick={clearFile}>Hapus file</button>}
      {file && documentSize && (
        <CompositePreview {...documentSize} layers={layers} thumbnails={thumbs} hidden={previewHidden} />
      )}
      {!!layers.length && (
        <fieldset disabled={busy}>
          <p>
            {documentSize && documentSize.width + ' × ' + documentSize.height + ' px · ' + documentSize.depth + '-bit · '}
            {selectedCount} / {available.length} layer
          </p>
          {(selectedCount > 0 || (visible.length > 0 && visible.length < available.length)) && (
            <div className="pair">
              {selectedCount > 0 && (
                <button type="button" onClick={() =>
                  select(selectedCount === available.length ? [] : available.map((layer) => layer.index))}>
                  {selectedCount === available.length ? 'Hapus pilihan' : 'Pilih semua'}
                </button>
              )}
              {visible.length > 0 && visible.length < available.length && (
                <button type="button" onClick={() => select(visible.map((layer) => layer.index))}>
                  Pilih yang tampil
                </button>
              )}
            </div>
          )}
          <div style={{ maxHeight: '45vh', overflowY: 'auto' }}>
            {layers.map((l) => (
              <div key={l.index} style={{
                display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 44px', gap: 8, alignItems: 'center',
              }}>
                <label style={{
                  display: 'grid', gridTemplateColumns: '44px 40px minmax(0, 1fr)',
                  alignItems: 'center', overflowWrap: 'anywhere', paddingBlock: 6,
                }}>
                  <input
                    type="checkbox"
                    checked={!failedIndices.has(l.index) && indices.includes(l.index)}
                    disabled={failedIndices.has(l.index)}
                    onChange={(e) =>
                      select(e.target.checked ? [...indices, l.index] : indices.filter((i) => i !== l.index))
                    }
                  />
                  <Thumbnail blob={thumbs[l.index]} />
                  <span>
                    {[...l.groupPath, l.name].join(' / ')}
                    <br />
                    {l.width} × {l.height} · {l.blend}
                    {l.effectiveHidden ? ' · Tersembunyi' : ''}
                    {l.maskStatus === 'unsupported' ? ' · Mask tidak didukung' : ''}
                    {failedIndices.has(l.index) ? ' · Gagal dipulihkan' : ''}
                  </span>
                </label>
                {thumbs[l.index] && (
                  <button type="button" className="tool-quiet" style={{ display: 'grid', placeItems: 'center', padding: 0 }}
                    aria-label={'Visibilitas layer ' + (l.index + 1) + ' ' + l.name}
                    aria-pressed={!previewHidden.has(l.index)}
                    onClick={() => hideInPreview((current) => {
                      const next = new Set(current);
                      if (next.has(l.index)) next.delete(l.index);
                      else next.add(l.index);
                      return next;
                    })}>
                    {previewHidden.has(l.index) ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                )}
              </div>
            ))}
          </div>
          <label>
            Ukuran PNG
            <LunarSelect
              value={Number(full)}
              onValueChange={selectedValue => {
                canvas(selectedValue === '1');
                output(undefined);
                fail('');
              }}
            >
              <LunarOption value="0">Batas layer</LunarOption>
              <LunarOption value="1">Kanvas asli</LunarOption>
            </LunarSelect>
          </label>
          {!busy && !url && file && available.length > 0 && (
            <button type="button" className="primary" onClick={() => {
              if (!selectedCount) select(available.map((layer) => layer.index));
              else start(file, false);
            }}>
              {selectedCount ? 'Ekspor layer' : `Pilih semua layer (${available.length})`}
            </button>
          )}
        </fieldset>
      )}
      {busy && (
        <>
          <progress value={progress} aria-label="Pemrosesan layer" />
          <button type="button" onClick={file ? stop : clearFile}>Batalkan</button>
        </>
      )}
      {url && (
        <a className="primary" download="layers.zip" href={url}>
          Unduh ZIP
        </a>
      )}
      {!!failures.length && (
        <details>
          <summary>Lihat laporan ({failures.length} layer gagal)</summary>
          <ul>
            {failures.map(({ index, name, message, channel, byteOffset }) => (
              <li key={index} style={{ overflowWrap: 'anywhere' }}>
                {index + 1}. {name} · {message}
                {channel === undefined ? '' : ` · channel ${channel}`}
                {byteOffset === undefined ? '' : ` · byte ${byteOffset}`}
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
    </Studio>
  );
}
