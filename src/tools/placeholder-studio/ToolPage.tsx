import { LunarColor } from '../../components/LunarColor';
import { LunarSelect, LunarOption } from '../../components/LunarSelect';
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
          <LunarSelect
            value={presets.findIndex((p) => p.width === c.width && p.height === c.height)}
            onValueChange={selectedValue => {
              fail('');
              const p = presets[+selectedValue];
              if (p) set({ ...c, width: p.width, height: p.height });
            }}
          >
            <LunarOption value={-1}>Kustom</LunarOption>
            {presets.map((p, i) => (
              <LunarOption key={p.id} value={i}>
                {p.label}
              </LunarOption>
            ))}
          </LunarSelect>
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
            <LunarSelect value={c.font} onValueChange={selectedValue => { set({ ...c, font: selectedValue }); fail(''); }}>
              {Object.keys(fonts).map((k) => (
                <LunarOption key={k} value={k}>
                  {fonts[k].split(',')[0]}
                </LunarOption>
              ))}
            </LunarSelect>
          </label>
          <label>
            Perataan
            <LunarSelect value={c.align} onValueChange={selectedValue => { set({ ...c, align: selectedValue }); fail(''); }}>
              <LunarOption value="left">Kiri</LunarOption>
              <LunarOption value="center">Tengah</LunarOption>
              <LunarOption value="right">Kanan</LunarOption>
            </LunarSelect>
          </label>
          <label>
            Warna teks
            <LunarColor
              value={c.textColor}
              onValueChange={selectedColor => { set({ ...c, textColor: selectedColor }); fail(''); }}
            />
          </label>
          <label>
            Latar
            <LunarColor
              disabled={c.transparent}
              value={c.background}
              onValueChange={selectedColor => { set({ ...c, background: selectedColor }); fail(''); }}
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
            <LunarSelect value={format} onValueChange={selectedValue => { change(selectedValue); fail(''); }}>
              {['png', 'jpg', 'webp', 'svg'].map((f) => (
                <LunarOption disabled={c.transparent && f === 'jpg'} key={f} value={f}>
                  {f.toUpperCase()}
                </LunarOption>
              ))}
            </LunarSelect>
          </label>
          <label>
            Skala
            <LunarSelect value={scale} disabled={format === 'svg'} onValueChange={selectedValue => { zoom(+selectedValue); fail(''); }}>
              {[1, 2, 3].map((n) => (
                <LunarOption key={n} value={n}>
                  {n}×
                </LunarOption>
              ))}
            </LunarSelect>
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
