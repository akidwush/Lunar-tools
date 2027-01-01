import { LunarColor } from '../../components/LunarColor';
import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useMemo, useRef, useState } from 'react';
import fontUrl from '../text-to-vector/NotoSans-Regular.ttf?url';
import { Studio, save } from '../shared/Local';
import { FONT_NAME, MAX_TEXT, initialSettings, motions, planText, textXml, type Settings } from './engine';
import { colorModes, palettes } from './colors';
import { timingModes } from './timing';
import { readLocalFont, type LocalFont } from './local-font';
import './styles.css';

export default function Text2d() {
  const [text, setText] = useState('');
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const result = useMemo(() => {
    try {
      return { plan: planText(text, settings) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Gagal menata teks.' };
    }
  }, [text, settings]);
  const { plan, error } = result;
  const [status, setStatus] = useState('');
  const [font, setFont] = useState<LocalFont>();
  const [fontError, setFontError] = useState('');
  const [loadingFont, setLoadingFont] = useState(false);
  const fontRequest = useRef(0);
  const activeFont = useRef<FontFace>(undefined);

  useEffect(() => () => {
    fontRequest.current++;
    if (activeFont.current) document.fonts.delete(activeFont.current);
  }, []);

  async function loadFont(file: File) {
    const request = ++fontRequest.current;
    setLoadingFont(true);
    setFontError('');
    setStatus('');
    try {
      const next = await readLocalFont(file, request);
      if (request !== fontRequest.current) return;
      if (activeFont.current) document.fonts.delete(activeFont.current);
      document.fonts.add(next.face);
      activeFont.current = next.face;
      setFont(next);
    } catch (error) {
      if (request === fontRequest.current)
        setFontError(error instanceof Error ? error.message : 'Font gagal dimuat.');
    } finally {
      if (request === fontRequest.current) setLoadingFont(false);
    }
  }

  function resetFont() {
    fontRequest.current++;
    if (activeFont.current) document.fonts.delete(activeFont.current);
    activeFont.current = undefined;
    setFont(undefined);
    setLoadingFont(false);
    setFontError('');
    setStatus('');
  }

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setStatus('');
    setSettings((previous) => ({ ...previous, [key]: value }));
  }

  return <Studio title="Animasi Teks 2D">
    <label>Teks<textarea rows={4} maxLength={MAX_TEXT} value={text} onChange={(event) => {
      setStatus(''); setText(event.target.value);
    }} /></label>
    {error && <p role="alert">{error}</p>}
    {plan && plan.units.length > 0 && (
      <svg className="text-2d-preview" viewBox="0 0 1080 1080"
        style={font ? { fontFamily: '"' + font.face.family + '", "Lunar Animation Noto", sans-serif' } : undefined}
        role="img" aria-label="Pratinjau tata letak teks">
        {plan.units.map((unit, index) => <text key={index} x={540 + unit.x} y={540 + unit.y}
          fill={unit.color} fontSize={plan.fontSize} dominantBaseline="central" textAnchor="middle">{unit.value}</text>)}
      </svg>
    )}
    <div className="pair">
      <label>Preset<LunarSelect value={settings.motion} onValueChange={selectedValue => update('motion', selectedValue as Settings['motion'])}>
        {Object.entries(motions).map(([id, motion]) => <LunarOption key={id} value={id}>{motion.name}</LunarOption>)}
      </LunarSelect></label>
      <label>Unit animasi<LunarSelect value={settings.unit} onValueChange={selectedValue => update('unit', selectedValue as Settings['unit'])}>
        <LunarOption value="character">Karakter</LunarOption><LunarOption value="word">Kata</LunarOption>
      </LunarSelect></label>
    </div>
    <div className="pair">
      <label>Durasi layer ({settings.duration} ms)
        <input type="range" min={1000} max={5000} step={100} value={settings.duration}
          onChange={(event) => update('duration', Number(event.target.value))} /></label>
      <label>Jeda layer ({settings.stagger} ms)
        <input type="range" min={0} max={300} step={10} value={settings.stagger}
          onChange={(event) => update('stagger', Number(event.target.value))} /></label>
      <label>Jarak teks ({settings.spacing} px)
        <input type="range" min={32} max={100} value={settings.spacing}
          onChange={(event) => update('spacing', Number(event.target.value))} /></label>
    </div>
    <details className="text-2d-settings">
      <summary>Font</summary>
      <label>Font lokal (TTF atau OTF)<ToolFileInput accept=".ttf,.otf,font/ttf,font/otf" onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void loadFont(file);
        event.target.value = '';
      }} /></label>
      {loadingFont && <p role="status">Memuat font…</p>}
      {fontError && <p role="alert">{fontError}</p>}
      {font && <button type="button" onClick={resetFont}>Gunakan Noto Sans</button>}
    </details>
    <details className="text-2d-settings">
      <summary>Warna layer</summary>
      <div className="pair">
        <label>Pola warna<LunarSelect value={settings.colorMode} onValueChange={selectedValue => {
          const mode = (Object.keys(colorModes) as Settings['colorMode'][]).find((key) => key === selectedValue);
          if (mode) update('colorMode', mode);
        }}>
          {Object.entries(colorModes).map(([id, label]) => <LunarOption key={id} value={id}>{label}</LunarOption>)}
        </LunarSelect></label>
        {settings.colorMode === 'single' ? (
          <label>Warna teks<LunarColor value={settings.color}
            onValueChange={selectedColor => update('color', selectedColor)} /></label>
        ) : (
          <label>Palet<LunarSelect value={settings.palette} onValueChange={selectedValue => update('palette', Number(selectedValue))}>
            {palettes.map(({ name }, index) => <LunarOption key={name} value={index}>{name}</LunarOption>)}
          </LunarSelect></label>
        )}
        {settings.colorMode === 'repeat' && <label>Layer per warna ({settings.repeatEvery})
          <input type="range" min={1} max={24} value={settings.repeatEvery}
            onChange={(event) => update('repeatEvery', Number(event.target.value))} /></label>}
      </div>
    </details>
    <details className="text-2d-settings">
      <summary>Kurva waktu</summary>
      <div className="pair">
        <label>Pola waktu<LunarSelect value={settings.timing} onValueChange={selectedValue => {
          const mode = (Object.keys(timingModes) as Settings['timing'][]).find((key) => key === selectedValue);
          if (mode) update('timing', mode);
        }}>
          {Object.entries(timingModes).map(([id, label]) => <LunarOption key={id} value={id}>{label}</LunarOption>)}
        </LunarSelect></label>
        {settings.timing !== 'fixed' && <>
          <label>Rentang minimum ({settings.spread} ms)
            <input type="range" min={0} max={10000} step={100} value={settings.spread}
              onChange={(event) => update('spread', Number(event.target.value))} /></label>
          <label>Variasi acak ({settings.randomness}%)
            <input type="range" min={0} max={100} value={settings.randomness}
              onChange={(event) => update('randomness', Number(event.target.value))} /></label>
          <label>Benih acak
            <input type="range" min={1} max={999} value={settings.seed}
              onChange={(event) => update('seed', Number(event.target.value))} /></label>
        </>}
      </div>
    </details>
    <label className="check"><input type="checkbox" checked={settings.extend}
      onChange={(event) => update('extend', event.target.checked)} /> Tahan layer sampai akhir</label>
    {plan && plan.units.length > 0 && <>
      <p>{plan.units.length} layer · {(plan.duration / 1000).toLocaleString('id-ID')} detik · 60 FPS</p>
      <div className="text-2d-timeline" aria-label="Timeline layer">
        {plan.units.slice(0, 24).map((unit, index) => <div className="text-2d-track" key={index}>
          <span title={unit.value}>{unit.value}</span>
          <span aria-label={`${unit.start}–${unit.end} ms`}><i style={{
            backgroundColor: unit.color,
            marginLeft: `${100 * unit.start / plan.duration}%`, width: `${100 * (unit.end - unit.start) / plan.duration}%`,
          }} /></span>
        </div>)}
      </div>
    </>}
    <button className="primary" type="button" disabled={loadingFont || !plan?.units.length} onClick={() => {
      if (!plan) return;
      save(new Blob([textXml(plan, settings, font?.name)], { type: 'application/xml' }), 'lunar-teks-2d.xml');
      setStatus('XML siap diimpor ke Alight Motion.');
    }}>Unduh XML</button>
    {status && <p role="status">{status}</p>}
    {font ? (
      <button type="button" onClick={() => save(font.file, font.name)}>Unduh font {font.name}</button>
    ) : <a href={fontUrl} download={FONT_NAME}>Unduh font Noto Sans</a>}
  </Studio>;
}
