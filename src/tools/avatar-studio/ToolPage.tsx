import { LunarColor } from '../../components/LunarColor';
import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useMemo, useState } from 'react';
import { Studio, save, useUrl } from '../shared/Local';
import { avatar, CONFIG_LIMIT, DEFAULT, isStyle, parseConfig, STYLE_NAMES, type Config } from './engine';
import './styles.css';

export default function AvatarStudio() {
  const [config, setConfig] = useState(DEFAULT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const svg = useMemo(() => config.seed.trim() ? new Blob([avatar(config)], { type: 'image/svg+xml' }) : undefined, [config]);
  const url = useUrl(svg);

  function change(patch: Partial<Config>) {
    setConfig({ ...config, ...patch });
    setError('');
  }

  async function raster() {
    if (!svg || !url) return;
    setBusy(true);
    setError('');
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = config.size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error();
      ctx.drawImage(image, 0, 0, config.size, config.size);
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!png) throw Error();
      save(png, 'avatar-lunar.png');
    } catch {
      setError('PNG gagal dibuat. Coba ukuran lain.');
    } finally {
      setBusy(false);
    }
  }

  async function importConfig(file: File) {
    setBusy(true);
    try {
      if (!file.size || file.size > CONFIG_LIMIT) throw Error();
      const input: unknown = JSON.parse(await file.text());
      setConfig(parseConfig(input));
      setError('');
    } catch {
      setError('Pilih JSON konfigurasi Avatar Studio yang valid hingga 16 KiB.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Studio title="Avatar Studio">
      {url && <img className="avatar-studio-preview" alt="Pratinjau avatar" src={url} />}
      <fieldset disabled={busy}>
        <div className="pair">
          <label>Gaya
            <LunarSelect value={config.style} onValueChange={selectedValue => {
              const style = selectedValue;
              if (isStyle(style)) change({ style });
            }}>
              {Object.entries(STYLE_NAMES).map(([style, name]) => <LunarOption key={style} value={style}>{name}</LunarOption>)}
            </LunarSelect>
          </label>
          <label>Ukuran
            <LunarSelect value={config.size} onValueChange={selectedValue => change({ size: Number(selectedValue) })}>
              {[...new Set([128, 256, 512, 1024, config.size])].sort((a, b) => a - b)
                .map((size) => <LunarOption key={size} value={size}>{size} × {size} px</LunarOption>)}
            </LunarSelect>
          </label>
          <label>Seed
            <input value={config.seed} maxLength={80} onChange={(event) => change({ seed: event.target.value })} />
          </label>
          <button type="button" onClick={() => change({ seed: crypto.randomUUID().slice(0, 12) })}>Acak seed</button>
          <label>Warna latar
            <LunarColor value={config.background} disabled={config.transparent} onValueChange={selectedColor => change({ background: selectedColor })} />
          </label>
          <label className="check">
            <input type="checkbox" checked={config.transparent} onChange={(event) => change({ transparent: event.target.checked })} />Transparan
          </label>
        </div>
        <label>Sudut {config.radius}%
          <input type="range" min="0" max="50" value={config.radius} onChange={(event) => change({ radius: Number(event.target.value) })} />
        </label>
        <div className="pair">
          <button type="button" disabled={!svg} onClick={() => { if (svg) save(svg, 'avatar-lunar.svg'); }}>Unduh SVG</button>
          <button type="button" className="primary" disabled={!url} onClick={() => void raster()}>Unduh PNG</button>
          <button type="button" disabled={!svg} onClick={() => save(new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }), 'avatar-lunar.json')}>Unduh konfigurasi</button>
          <label>Impor konfigurasi
            <ToolFileInput accept=".json,application/json" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importConfig(file);
            }} />
          </label>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </Studio>
  );
}
