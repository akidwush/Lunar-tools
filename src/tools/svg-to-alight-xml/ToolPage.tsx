import { useEffect, useMemo, useRef, useState } from 'react';
import { Studio, save, useUrl } from '../shared/Local';
import { MODES, type Options } from './options';
import type { Command, Reply, Result } from './worker';
import './styles.css';

const MODE_OPTIONS = Object.keys(MODES).filter((key): key is keyof typeof MODES => Object.hasOwn(MODES, key));

export default function SvgToAlightXml() {
  const [file, setFile] = useState<File>();
  const [options, setOptions] = useState<Options>();
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const worker = useRef<Worker | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const preview = useMemo(() => result && new Blob([result.svg], { type: 'image/svg+xml' }), [result]);
  const previewUrl = useUrl(preview);

  function stop() {
    clearTimeout(timer.current);
    timer.current = undefined;
    worker.current?.terminate();
    worker.current = null;
  }
  useEffect(() => stop, []);

  function run(command: Command) {
    if (timer.current !== undefined) stop();
    setResult(undefined);
    setError('');
    setBusy(true);
    function fail(message: string) {
      stop();
      setBusy(false);
      setError(message);
    }
    try {
      const job = worker.current ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.current = job;
      job.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (worker.current !== job) return;
        clearTimeout(timer.current);
        timer.current = undefined;
        setBusy(false);
        if ('options' in data) setOptions(data.options);
        if ('error' in data) setError(data.error);
        else setResult(data.result);
      };
      job.onerror = () => fail('Worker konversi gagal dimuat.');
      timer.current = setTimeout(() => fail('Konversi melewati 30 detik. Kurangi kompleksitas SVG.'), 30_000);
      job.postMessage(command);
    } catch {
      fail('Konversi tidak dapat dimulai.');
    }
  }

  function edit(patch: Partial<Options>) {
    if (!options) return;
    setOptions({ ...options, ...patch });
    setResult(undefined);
    setError('');
  }

  function changeLayer(key: number, patch: Partial<Options['layers'][number]>) {
    if (!options) return;
    edit({ layers: options.layers.map((entry) => entry.key === key ? { ...entry, ...patch } : entry) });
  }

  return (
    <Studio title="SVG → Alight XML">
      <label>
        SVG · 2 MiB
        <input type="file" accept=".svg,image/svg+xml" onChange={(event) => {
          const selected = event.target.files?.[0];
          event.target.value = '';
          if (!selected) return;
          setFile(selected);
          setOptions(undefined);
          run({ file: selected });
        }} />
      </label>
      {previewUrl && result && (
        <figure className="alight-preview">
          <img src={previewUrl} alt="Pratinjau layer Alight XML" />
          <figcaption>
            <span>{result.shapes} bentuk</span>
            {options?.mode === 'color-groups' && <span>{result.colorLayers} grup warna</span>}
            {options?.mode === 'small-patch-cleanup' && <span>{result.removed} patch dihapus</span>}
          </figcaption>
        </figure>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Memproses SVG…</p>}
      {options && (
        <fieldset disabled={busy}>
          <label>Nama proyek
            <input maxLength={80} value={options.title} onChange={(event) => edit({ title: event.target.value })} />
          </label>
          <label>
            Mode konversi
            <select value={options.mode} onChange={(event) => {
              const mode = MODE_OPTIONS.find((key) => key === event.target.value);
              if (mode) edit({ mode });
            }}>
              {MODE_OPTIONS.map((id) => <option key={id} value={id}>{MODES[id]}</option>)}
            </select>
          </label>
          {options.mode === 'small-patch-cleanup' && <label>
            Ambang patch (% luas kanvas)
            <input type="number" min="0" max="0.25" step="0.001" value={options.patchPercent} onChange={(event) => edit({ patchPercent: Number(event.target.value) })} />
          </label>}
          <div className="pair">
            <label>Lebar kanvas (px)
              <input type="number" min="1" max="4096" value={options.width || ''} onChange={(event) => edit({ width: Number(event.target.value) })} />
            </label>
            <label>Tinggi kanvas (px)
              <input type="number" min="1" max="4096" value={options.height || ''} onChange={(event) => edit({ height: Number(event.target.value) })} />
            </label>
            <label>FPS
              <input type="number" min="1" max="240" value={options.fps || ''} onChange={(event) => edit({ fps: Number(event.target.value) })} />
            </label>
            <label>Durasi (ms)
              <input type="number" min="100" max="600000" step="10" value={options.duration || ''} onChange={(event) => edit({ duration: Number(event.target.value) })} />
            </label>
          </div>
          <details className="alight-layers">
            <summary>Layer · {options.layers.filter((entry) => entry.enabled).length}/{options.layers.length}</summary>
            <label className="check"><input type="checkbox" checked={options.nested} onChange={(event) => edit({ nested: event.target.checked })} />Pertahankan grup SVG</label>
            <div className="pair">
              <button type="button" onClick={() => edit({ layers: options.layers.map((entry) => ({ ...entry, enabled: true })) })}>Pilih semua</button>
              <button type="button" onClick={() => edit({ layers: options.layers.map((entry) => ({ ...entry, enabled: false })) })}>Kosongkan</button>
            </div>
            <ul>
              {options.layers.map((entry, index) => (
                <li key={entry.key}>
                  <label className="alight-layer-toggle">
                    <input type="checkbox" checked={entry.enabled} aria-label={`Sertakan layer ${index + 1}`} onChange={(event) => changeLayer(entry.key, { enabled: event.target.checked })} />
                  </label>
                  <input aria-label={`Nama layer ${index + 1}`} value={entry.label} maxLength={80} onChange={(event) => changeLayer(entry.key, { label: event.target.value })} />
                </li>
              ))}
            </ul>
          </details>
        </fieldset>
      )}
      {busy ? <button onClick={() => { stop(); setBusy(false); }}>Batalkan</button> :
        file && <button className="primary" onClick={() => run({ file, options })}>Buat XML</button>}
      {result && options && (
        <button onClick={() => save(new Blob([result.xml], { type: 'application/xml;charset=utf-8' }), (options.title.trim().replace(/[\\/:*?"<>|]/g, '-') || 'lunar') + '.xml')}>
          Unduh XML
        </button>
      )}
    </Studio>
  );
}
