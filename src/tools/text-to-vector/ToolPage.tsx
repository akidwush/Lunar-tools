import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Studio, save, useUrl } from '../shared/Local';
import { DEFAULTS, FONTS, MAX_TEXT_LENGTH, type Settings } from './options';
import type { Command, Reply, Result } from './worker';
import './styles.css';

export default function TextToVector() {
  const [settings, setSettings] = useState(DEFAULTS);
  const [font, setFont] = useState<File>();
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const worker = useRef<Worker | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const svg = useMemo(() => result && new Blob([result.svg], { type: 'image/svg+xml' }), [result]);
  const preview = useUrl(svg);

  function stop() {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
  }
  useEffect(() => stop, []);

  function change(patch: Partial<Settings>) {
    setSettings({ ...settings, ...patch });
    setResult(undefined);
    setError('');
  }

  function run() {
    stop();
    setResult(undefined);
    setError('');
    setBusy(true);
    try {
      const task = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.current = task;
      function fail(message: string) {
        stop();
        setBusy(false);
        setError(message);
      }
      task.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (task !== worker.current) return;
        if ('error' in data) return fail(data.error);
        stop();
        setResult(data.result);
        setBusy(false);
      };
      task.onerror = () => fail('Worker font lokal gagal dimuat.');
      timer.current = setTimeout(() => fail('Konversi melewati 30 detik. Kurangi teks atau pilih font lain.'), 30_000);
      const command: Command = { settings, customFont: font };
      task.postMessage(command);
    } catch {
      stop();
      setBusy(false);
      setError('Konversi tidak dapat dimulai.');
    }
  }

  return (
    <Studio title="Text to Vector">
      {preview && result && (
        <figure className="text-vector-preview">
          <img src={preview} alt="Pratinjau teks vektor" />
          <figcaption>{result.layers} layer</figcaption>
        </figure>
      )}
      <fieldset disabled={busy}>
        <label>Teks
          <textarea rows={3} value={settings.text} maxLength={MAX_TEXT_LENGTH}
            onChange={(event) => change({ text: event.target.value })} />
        </label>
        <label>Font lokal
          <select value={font ? 'custom' : settings.font} onChange={(event) => {
            const value = event.target.value;
            if (value === 'sans' || value === 'serif') {
              setFont(undefined);
              change({ font: value });
            }
          }}>
            {Object.entries(FONTS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            {font && <option value="custom">{font.name}</option>}
          </select>
        </label>
        <label>Font TTF atau OTF · 8 MiB
          <ToolFileInput accept=".ttf,.otf,font/ttf,font/otf" onChange={(event) => {
            const selected = event.target.files?.[0];
            event.target.value = '';
            if (!selected) return;
            setFont(selected);
            setResult(undefined);
            setError('');
          }} />
        </label>
        <div className="pair">
          <label>Layer
            <select value={settings.mode} onChange={(event) => change({ mode: event.target.value === 'word' ? 'word' : 'character' })}>
              <option value="character">Per karakter</option>
              <option value="word">Per kata</option>
            </select>
          </label>
          <label>Gaya vektor
            <select value={settings.paint} onChange={(event) => {
              const paint = event.target.value;
              if (paint === 'fill' || paint === 'stroke' || paint === 'both') change({ paint });
            }}>
              <option value="fill">Isi</option>
              <option value="stroke">Garis</option>
              <option value="both">Isi dan garis</option>
            </select>
          </label>
          <label>Ukuran huruf (px)
            <input type="number" min="8" max="900" value={settings.fontSize || ''} onChange={(event) => change({ fontSize: Number(event.target.value) })} />
          </label>
          <label>Jarak huruf (px)
            <input type="number" min="-20" max="120" value={settings.tracking} onChange={(event) => change({ tracking: Number(event.target.value) })} />
          </label>
          <label>Margin kanvas (px)
            <input type="number" min="0" max="400" value={settings.padding} onChange={(event) => change({ padding: Number(event.target.value) })} />
          </label>
          {settings.paint !== 'fill' && <label>Tebal garis (px)
            <input type="number" min="0.1" max="20" step="0.1" value={settings.strokeWidth || ''} onChange={(event) => change({ strokeWidth: Number(event.target.value) })} />
          </label>}
          {settings.paint !== 'stroke' && <label>Warna isi
            <input type="color" value={settings.fill} onChange={(event) => change({ fill: event.target.value })} />
          </label>}
          {settings.paint !== 'fill' && <label>Warna garis
            <input type="color" value={settings.stroke} onChange={(event) => change({ stroke: event.target.value })} />
          </label>}
          <label>FPS
            <input type="number" min="1" max="240" value={settings.fps || ''} onChange={(event) => change({ fps: Number(event.target.value) })} />
          </label>
          <label>Durasi (ms)
            <input type="number" min="100" max="600000" step="10" value={settings.duration || ''} onChange={(event) => change({ duration: Number(event.target.value) })} />
          </label>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {busy ? <>
        <p role="status">Membuat path teks…</p>
        <button onClick={() => { stop(); setBusy(false); }}>Batalkan</button>
      </> : <button className="primary" disabled={!settings.text.trim()} onClick={run}>Buat vektor</button>}
      {result && svg && <div className="pair">
        <button onClick={() => save(svg, 'teks-lunar.svg')}>Unduh SVG</button>
        <button onClick={() => save(new Blob([result.xml], { type: 'application/xml;charset=utf-8' }), 'teks-lunar.xml')}>Unduh XML</button>
      </div>}
    </Studio>
  );
}
