import { useEffect, useRef, useState } from 'react';
import { Studio, useUrl } from '../shared/Local';
import type { Update, Metadata } from './engine';

function Thumbnail({ blob }: { blob?: Blob }) {
  const url = useUrl(blob);
  return url ? <img alt="" width="48" height="48" src={url} /> : null;
}
export default function Layers() {
  const [file, load] = useState<File>(),
    [layers, list] = useState<Metadata[]>([]),
    [thumbs, preview] = useState<Record<number, Blob>>({});
  const [indices, choose] = useState<number[]>([]),
    [full, canvas] = useState(false),
    [size, dimensions] = useState('');
  const [progress, tell] = useState<number>(),
    [error, fail] = useState(''),
    [zip, output] = useState<Blob>();
  const url = useUrl(zip),
    worker = useRef<Worker | null>(null);
  const busy = progress !== undefined;
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    tell(undefined);
  }
  useEffect(() => () => worker.current?.terminate(), []);
  function start(file: File, inspect: boolean) {
    stop();
    fail('');
    output(undefined);
    if (inspect) {
      load(file);
      list([]);
      preview({});
      choose([]);
      dimensions('');
    }
    if (file.size > 64 * 1024 ** 2) return fail('PSD melebihi batas 64 MiB.');
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    tell(0);
    w.onerror = () => {
      if (w === worker.current) {
        stop();
        fail('Gagal memproses PSD.');
      }
    };
    w.onmessage = ({ data }: MessageEvent<Update>) => {
      if (worker.current !== w) return;
      switch (data.type) {
        case 'info': {
          const rows = data.layers.filter((l) => l.pixel).reverse();
          list(rows);
          choose(rows.map((l) => l.index));
          dimensions(data.width + ' × ' + data.height + ' px');
          break;
        }
        case 'thumbnail':
          preview((old) => ({ ...old, [data.index]: data.blob }));
          break;
        case 'progress':
          tell(data.done / data.total);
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
    w.postMessage({ file, options: { preview: inspect, full, indices } });
  }
  function select(next: number[]) {
    output(undefined);
    choose(next);
  }
  return (
    <Studio title="Anime Layer Splitter">
      <label>
        PSD RGB 8-bit · 64 MiB
        <input
          type="file"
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
            {size} · {indices.length} / {layers.length} layer
          </p>
          <div className="pair">
            <button
              onClick={() => select(indices.length === layers.length ? [] : layers.map((l) => l.index))}
            >
              {indices.length === layers.length ? 'Hapus pilihan' : 'Pilih semua'}
            </button>
            <button onClick={() => select(layers.filter((l) => !l.effectiveHidden).map((l) => l.index))}>
              Pilih yang tampil
            </button>
          </div>
          <div style={{ maxHeight: '45vh', overflowY: 'auto' }}>
            {layers.map((l) => (
              <label className="check" key={l.index} style={{ overflowWrap: 'anywhere', paddingBlock: 6 }}>
                <input
                  type="checkbox"
                  checked={indices.includes(l.index)}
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
            <button disabled={!indices.length} className="primary" onClick={() => file && start(file, false)}>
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
      {error && <p role="alert">{error}</p>}
    </Studio>
  );
}
