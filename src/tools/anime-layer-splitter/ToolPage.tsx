import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useRef, useState } from 'react';
import { Studio, useUrl } from '../shared/Local';
import type { Update, Metadata, Options } from './engine';

const FALLBACK_MAX_FILE = 8 * 1024 ** 2;

function Thumbnail({ blob }: { blob?: Blob }) {
  const url = useUrl(blob);
  return url ? <img alt="" width="48" height="48" src={url} /> : null;
}
export default function Layers() {
  const [file, load] = useState<File>(),
    [layers, list] = useState<Metadata[]>([]),
    [thumbs, preview] = useState<Record<number, Blob>>({});
  const [failures, recordFailures] = useState<Extract<Update, { type: 'layer-error' }>['failure'][]>([]);
  const [indices, choose] = useState<number[]>([]),
    [full, canvas] = useState(false),
    [size, dimensions] = useState('');
  const [progress, tell] = useState<number>(),
    [error, fail] = useState(''),
    [zip, output] = useState<Blob>();
  const url = useUrl(zip),
    job = useRef<{ worker?: Worker } | null>(null);
  const busy = progress !== undefined;
  const failedIndices = new Set(failures.map(({ index }) => index));
  const available = layers.filter(({ index }) => !failedIndices.has(index));
  const selectedCount = indices.filter((index) => !failedIndices.has(index)).length;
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
  function start(file: File, inspect: boolean) {
    stop();
    fail('');
    output(undefined);
    if (inspect) {
      load(file);
      list([]);
      preview({});
      recordFailures([]);
      choose([]);
      dimensions('');
    }
    if (file.size > 64 * 1024 ** 2) return fail('PSD melebihi batas 64 MiB.');
    const operation: { worker?: Worker } = {};
    job.current = operation;
    tell(0);
    const active = () => job.current === operation;
    const options: Options = { preview: inspect, full, indices: [...new Set([...indices, ...failedIndices])] };
    function receive(data: Update) {
      if (!active()) return;
      switch (data.type) {
        case 'info': {
          const rows = data.layers.filter((l) => l.pixel).reverse();
          list(rows);
          choose(rows.map((l) => l.index));
          dimensions(data.width + ' × ' + data.height + ' px · ' + data.depth + '-bit');
          break;
        }
        case 'thumbnail':
          preview((old) => ({ ...old, [data.index]: data.blob }));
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
      {!!layers.length && (
        <fieldset disabled={busy}>
          <p>
            {size} · {selectedCount} / {available.length} layer
          </p>
          <div className="pair">
            <button
              disabled={!available.length}
              onClick={() => select(selectedCount === available.length ? [] : available.map((l) => l.index))}
            >
              {selectedCount > 0 && selectedCount === available.length ? 'Hapus pilihan' : 'Pilih semua'}
            </button>
            <button onClick={() => select(available.filter((l) => !l.effectiveHidden).map((l) => l.index))}>
              Pilih yang tampil
            </button>
          </div>
          <div style={{ maxHeight: '45vh', overflowY: 'auto' }}>
            {layers.map((l) => (
              <label className="check" key={l.index} style={{ overflowWrap: 'anywhere', paddingBlock: 6 }}>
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
            ))}
          </div>
          <label>
            Ukuran PNG
            <select
              value={Number(full)}
              onChange={(e) => {
                canvas(e.target.value === '1');
                output(undefined);
              }}
            >
              <option value="0">Batas layer</option>
              <option value="1">Kanvas asli</option>
            </select>
          </label>
          {!busy && (
            <button disabled={!selectedCount} className="primary" onClick={() => file && start(file, false)}>
              Ekspor layer
            </button>
          )}
        </fieldset>
      )}
      {busy && (
        <>
          <progress value={progress} aria-label="Pemrosesan layer" />
          <button onClick={stop}>Batalkan</button>
        </>
      )}
      {url && (
        <a download="layers.zip" href={url}>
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
