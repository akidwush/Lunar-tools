import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useRef, useState } from 'react';
import { Studio, useUrl } from '../shared/Local';
import { dimensions, type Settings } from './engine';
import type { Reply } from './worker';

const controls = ['noise', 'smooth', 'edge', 'regions', 'artifacts', 'antialias'] as const;
const labels = [
  'Reduksi noise',
  'Kehalusan',
  'Pertahankan tepi',
  'Bersihkan noda',
  'Artefak JPEG',
  'Antialias',
];
const presets = [
  [65, 35, 85, 0, 60, 0],
  [80, 65, 95, 85, 80, 60],
  [0, 0, 100, 0, 0, 0],
];
type Source = { bitmap: ImageBitmap; file: File; jpeg: boolean };
type Output = { blob: Blob; palette: number[][] };
async function read(file: File): Promise<Source> {
  if (file.size < 12 || file.size > 15 * 1024 * 1024) throw Error('Ukuran file tidak valid. Maksimal 15 MB.');
  const h = new DataView(await file.slice(0, 24).arrayBuffer());
  const jpeg = h.getUint16(0) === 0xffd8 && h.getUint8(2) === 255;
  const png =
    h.byteLength >= 24 &&
    h.getUint32(0) === 0x89504e47 &&
    h.getUint32(4) === 0x0d0a1a0a &&
    h.getUint32(12) === 0x49484452;
  const webp = h.getUint32(0) === 0x52494646 && h.getUint32(8) === 0x57454250;
  if (!png && !jpeg && !webp) throw Error('Pilih PNG, JPG, atau WebP.');
  if (png) dimensions(h.getUint32(16), h.getUint32(20));
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    dimensions(bitmap.width, bitmap.height);
  } catch (e) {
    bitmap.close();
    throw e;
  }
  return { file, bitmap, jpeg };
}
export default function ImagePng() {
  const [src, setSource] = useState<Source>(),
    [output, setOutput] = useState<Output>(),
    [progress, setProgress] = useState<number>(),
    [error, fail] = useState('');
  const [values, adjust] = useState(presets[0]),
    [colors, setColors] = useState(0);
  const generation = useRef(0),
    worker = useRef<Worker | null>(null);
  const original = useUrl(src?.file),
    result = useUrl(output?.blob);
  const busy = progress !== undefined;
  function abort() {
    generation.current++;
    worker.current?.terminate();
    worker.current = null;
  }
  function stop() {
    abort();
    setProgress(undefined);
  }
  useEffect(() => abort, []);
  useEffect(() => () => src?.bitmap.close(), [src]);
  async function select(file?: File) {
    stop();
    setSource(undefined);
    setOutput(undefined);
    fail('');
    if (!file) return;
    const token = generation.current;
    setProgress(0);
    try {
      const source = await read(file);
      if (token !== generation.current) {
        source.bitmap.close();
        return;
      }
      setSource(source);
    } catch (e) {
      if (token === generation.current)
        fail(
          e instanceof Error && e.message === 'IMAGE_DIMENSIONS'
            ? 'Maksimal 4096 px per sisi dan 8 MP.'
            : 'Pilih PNG, JPG, atau WebP yang valid hingga 15 MB.',
        );
    } finally {
      if (token === generation.current) setProgress(undefined);
    }
  }
  function run() {
    if (!src || busy) return;
    stop();
    setProgress(0);
    setOutput(undefined);
    fail('');
    const token = generation.current;
    function failed() {
      if (token === generation.current) {
        stop();
        fail('Gambar gagal diproses. Coba gambar lain.');
      }
    }
    try {
      const { width, height } = src.bitmap,
        canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(src.bitmap, 0, 0);
      const pixels = ctx.getImageData(0, 0, width, height).data;
      const options: Settings = { colors };
      controls.forEach((k, i) => (options[k] = k === 'artifacts' && !src.jpeg ? 0 : values[i] / 100));
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.current = w;
      w.onerror = failed;
      w.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (token !== generation.current) return;
        if ('progress' in data) {
          setProgress(data.progress);
          return;
        }
        if ('error' in data) return failed();
        w.terminate();
        try {
          const { pixels, palette } = data.result;
          if (!(pixels.buffer instanceof ArrayBuffer)) return failed();
          ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0);
          canvas.toBlob((blob) => {
            if (token !== generation.current) return;
            if (!blob) return failed();
            setOutput({ blob, palette });
            stop();
          }, 'image/png');
        } catch {
          failed();
        }
      };
      w.postMessage({ pixels, width, height, options }, [pixels.buffer]);
    } catch {
      failed();
    }
  }
  return (
    <Studio title="Image to PNG">
      <label>
        JPG, PNG, WebP · 15 MB · 8 MP
        <ToolFileInput
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            void select(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      {src && (
        <>
          <p>
            {src.bitmap.width} × {src.bitmap.height} px
          </p>
          <div className={result ? 'pair' : ''}>
            <img src={original || undefined} alt="Gambar asli" />
            {result && <img src={result} alt="Hasil PNG" />}
          </div>
          {result && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap' }}>
                {output?.palette.map((c, i) => (
                  <span
                    key={i}
                    title={c.join(',')}
                    style={{ background: 'rgb(' + c.join(',') + ')', width: 18, height: 18 }}
                  />
                ))}
              </div>
              <a className="primary" href={result} download={src.file.name.replace(/\.[^.]+$/, '') + '.png'}>
                Unduh PNG
              </a>
            </>
          )}
        </>
      )}
      <fieldset disabled={busy} onChange={() => setOutput(undefined)}>
        <label>
          Mode
          <LunarSelect
            onValueChange={selectedValue => {
              adjust(presets[+selectedValue]);
              setColors(0);
              setOutput(undefined);
            }}
          >
            {['Foto', 'Logo / ilustrasi', 'Konversi saja'].map((name, i) => (
              <LunarOption key={name} value={i}>
                {name}
              </LunarOption>
            ))}
          </LunarSelect>
        </label>
        {controls.map((k, i) => (
          <label key={k}>
            {labels[i]} {k === 'artifacts' && !src?.jpeg ? 0 : values[i]}%
            <input
              type="range"
              min="0"
              max="100"
              disabled={k === 'artifacts' && !src?.jpeg}
              value={k === 'artifacts' && !src?.jpeg ? 0 : values[i]}
              onChange={(e) => adjust(values.map((v, j) => (j === i ? +e.target.value : v)))}
            />
          </label>
        ))}
        <label>
          Palet
          <LunarSelect value={colors} onValueChange={selectedValue => { setColors(+selectedValue); setOutput(undefined); }}>
            <LunarOption value={0}>Warna asli</LunarOption>
            {Array.from({ length: 63 }, (_, i) => (
              <LunarOption key={i} value={i + 2}>
                {i + 2} warna
              </LunarOption>
            ))}
          </LunarSelect>
        </label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {busy ? (
        <>
          <progress aria-label="Proses" max={100} value={progress} />
          <button onClick={stop}>Batalkan</button>
        </>
      ) : (
        <button className="primary" disabled={!src} onClick={run}>
          Proses PNG
        </button>
      )}
    </Studio>
  );
}
