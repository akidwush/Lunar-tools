import { useMemo, useState } from 'react';
import fontUrl from '../text-to-vector/NotoSans-Regular.ttf?url';
import { Studio, save } from '../shared/Local';
import { FONT_NAME, MAX_TEXT, initialSettings, motions, planText, textXml, type Settings } from './engine';
import { colorModes, palettes } from './colors';
import { timingModes } from './timing';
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
      <svg className="text-2d-preview" viewBox="0 0 1080 1080" role="img" aria-label="Pratinjau tata letak teks">
        {plan.units.map((unit, index) => <text key={index} x={540 + unit.x} y={540 + unit.y}
          fill={unit.color} fontSize={plan.fontSize} dominantBaseline="central" textAnchor="middle">{unit.value}</text>)}
      </svg>
    )}
    <div className="pair">
      <label>Preset<select value={settings.motion} onChange={(event) => update('motion', event.target.value as Settings['motion'])}>
        {Object.entries(motions).map(([id, motion]) => <option key={id} value={id}>{motion.name}</option>)}
      </select></label>
      <label>Unit animasi<select value={settings.unit} onChange={(event) => update('unit', event.target.value as Settings['unit'])}>
        <option value="character">Karakter</option><option value="word">Kata</option>
      </select></label>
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
      <summary>Warna layer</summary>
      <div className="pair">
        <label>Pola warna<select value={settings.colorMode} onChange={(event) => {
          const mode = (Object.keys(colorModes) as Settings['colorMode'][]).find((key) => key === event.target.value);
          if (mode) update('colorMode', mode);
        }}>
          {Object.entries(colorModes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        {settings.colorMode === 'single' ? (
          <label>Warna teks<input type="color" value={settings.color}
            onChange={(event) => update('color', event.target.value)} /></label>
        ) : (
          <label>Palet<select value={settings.palette} onChange={(event) => update('palette', Number(event.target.value))}>
            {palettes.map(({ name }, index) => <option key={name} value={index}>{name}</option>)}
          </select></label>
        )}
        {settings.colorMode === 'repeat' && <label>Layer per warna ({settings.repeatEvery})
          <input type="range" min={1} max={24} value={settings.repeatEvery}
            onChange={(event) => update('repeatEvery', Number(event.target.value))} /></label>}
      </div>
    </details>
    <details className="text-2d-settings">
      <summary>Kurva waktu</summary>
      <div className="pair">
        <label>Pola waktu<select value={settings.timing} onChange={(event) => {
          const mode = (Object.keys(timingModes) as Settings['timing'][]).find((key) => key === event.target.value);
          if (mode) update('timing', mode);
        }}>
          {Object.entries(timingModes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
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
    <button className="primary" type="button" disabled={!plan?.units.length} onClick={() => {
      if (!plan) return;
      save(new Blob([textXml(plan, settings)], { type: 'application/xml' }), 'lunar-teks-2d.xml');
      setStatus('XML siap diimpor ke Alight Motion.');
    }}>Unduh XML</button>
    {status && <p role="status">{status}</p>}
    <a href={fontUrl} download={FONT_NAME}>Unduh font Noto Sans</a>
  </Studio>;
}
