import { useState, useMemo } from 'react';
import { Studio, useUrl, save } from '../shared/Local';
import { localSvg, fonts, presets, type Config } from './engine';
import PromptPanel, { initialPrompt } from './PromptPanel';
const initial: Config = {
  width: 1280,
  height: 720,
  align: 'center',
  text: '',
  textColor: '#ffffff',
  background: '#49355e',
  font: 'lato',
  autoFit: true,
  transparent: false,
};
export default function Placeholder() {
  const [mode, setMode] = useState<'classic' | 'prompt'>('classic');
  const [prompt, setPrompt] = useState(initialPrompt);
  const [c, set] = useState(initial),
    [scale, zoom] = useState(1),
    [format, change] = useState('png'),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const result = useMemo(() => {
    try {
      return new Blob([localSvg(c)], { type: 'image/svg+xml' });
    } catch {
      return undefined;
    }
  }, [c]);
  const url = useUrl(result);
  async function download() {
    if (!result) return;
    const name = 'placeholder-' + c.width + 'x' + c.height + '.' + format;
    if (format === 'svg') return save(result, name);
    if (c.width * c.height * scale ** 2 > 32000000) return fail('Kurangi ukuran atau skala hingga 32 MP.');
    wait(true);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = c.width * scale;
      canvas.height = c.height * scale;
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      const mime = format === 'jpg' ? 'image/jpeg' : 'image/' + format;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.94));
      if (blob?.type !== mime) throw Error();
      save(blob, name);
    } catch {
      fail('Ekspor gagal. Pilih format atau ukuran lain.');
    } finally {
      wait(false);
    }
  }
  return (
    <Studio title="Placeholder Studio">
      <div className="pair" role="group" aria-label="Mode Placeholder">
        <button type="button" aria-pressed={mode === 'classic'} onClick={() => setMode('classic')}>Classic</button>
        <button type="button" aria-pressed={mode === 'prompt'} onClick={() => setMode('prompt')}>Prompt AI</button>
      </div>
      {mode === 'prompt' ? <PromptPanel input={prompt} update={setPrompt} /> : <>
      {url ? <img src={url} alt="Pratinjau placeholder" /> : <p role="alert">Ukuran harus 10–4000 px.</p>}
      <fieldset disabled={busy} onChange={() => fail('')}>
        <label>
          Ukuran
          <select
            value={presets.findIndex((p) => p.width === c.width && p.height === c.height)}
            onChange={(e) => {
              const p = presets[+e.target.value];
              if (p) set({ ...c, width: p.width, height: p.height });
            }}
          >
            <option value={-1}>Kustom</option>
            {presets.map((p, i) => (
              <option key={p.id} value={i}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <div className="pair">
          {(['width', 'height'] as const).map((k) => (
            <label key={k}>
              {k === 'width' ? 'Lebar' : 'Tinggi'} (px)
              <input
                type="number"
                min="10"
                max="4000"
                value={c[k] || ''}
                onChange={(e) => set({ ...c, [k]: +e.target.value })}
              />
            </label>
          ))}
        </div>
        <label>
          Teks
          <textarea value={c.text} maxLength={2000} onChange={(e) => set({ ...c, text: e.target.value })} />
        </label>
        <div className="pair">
          <label>
            Font
            <select value={c.font} onChange={(e) => set({ ...c, font: e.target.value })}>
              {Object.keys(fonts).map((k) => (
                <option key={k} value={k}>
                  {fonts[k].split(',')[0]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Perataan
            <select value={c.align} onChange={(e) => set({ ...c, align: e.target.value })}>
              <option value="left">Kiri</option>
              <option value="center">Tengah</option>
              <option value="right">Kanan</option>
            </select>
          </label>
          <label>
            Warna teks
            <input
              type="color"
              value={c.textColor}
              onChange={(e) => set({ ...c, textColor: e.target.value })}
            />
          </label>
          <label>
            Latar
            <input
              type="color"
              disabled={c.transparent}
              value={c.background}
              onChange={(e) => set({ ...c, background: e.target.value })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={c.autoFit}
              onChange={(e) => set({ ...c, autoFit: e.target.checked })}
            />
            Ukuran otomatis
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={c.transparent}
              onChange={(e) => {
                if (format === 'jpg') change('png');
                set({ ...c, transparent: e.target.checked });
              }}
            />
            Transparan
          </label>
          <label>
            Format
            <select value={format} onChange={(e) => change(e.target.value)}>
              {['png', 'jpg', 'webp', 'svg'].map((f) => (
                <option disabled={c.transparent && f === 'jpg'} key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <label>
            Skala
            <select value={scale} disabled={format === 'svg'} onChange={(e) => zoom(+e.target.value)}>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={!url} onClick={download}>
          Unduh {format.toUpperCase()}
        </button>
      </fieldset>
      </>}
    </Studio>
  );
}
