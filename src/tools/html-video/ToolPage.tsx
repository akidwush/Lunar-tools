import { LunarMediaPreview } from '../../components/LunarMediaPreview';
import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useRef, useState } from 'react';
import { exportFixed } from '../motion-2d/video';
import { Studio, save, useUrl } from '../shared/Local';
import { HTML_VIDEO_FPS, MAX_HTML_BYTES, withCanvasScene, type CaptureMode } from './sandbox';
import './styles.css';

const sizes = {
  landscape: [640, 360], portrait: [360, 640], square: [480, 480],
  landscapeHd: [1280, 720], portraitHd: [720, 1280], squareHd: [960, 960],
  portraitFullHd: [1080, 1920], square1080: [1080, 1080],
} as const;
const example = `<!doctype html>
<html lang="id">
<head><title>Orbit</title></head>
<body>
<canvas></canvas>
<script>
  const canvas = document.querySelector('canvas');
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const ctx = canvas.getContext('2d');
  const x = canvas.width / 2, y = canvas.height / 2;
  const radius = Math.min(x, y) * 0.64;

  function draw(ms) {
    const angle = ms * Math.PI / 2000;
    ctx.fillStyle = '#19112a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#745894';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#debbff';
    ctx.beginPath();
    ctx.arc(x + radius * Math.cos(angle), y + radius * Math.sin(angle), 16, 0, 2 * Math.PI);
    ctx.fill();
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
</script>
</body>
</html>`;

export default function HtmlVideo() {
  const [source, setSource] = useState('');
  const [mode, setMode] = useState<CaptureMode>('canvas');
  const [size, setSize] = useState<keyof typeof sizes>('landscape');
  const [seconds, setSeconds] = useState(4);
  const [fps, setFps] = useState<(typeof HTML_VIDEO_FPS)[number]>(30);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [video, setVideo] = useState<Blob>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [hasFrame, setHasFrame] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null);
  const active = useRef<AbortController | undefined>(undefined);
  const upload = useRef(0);
  const url = useUrl(video);
  const [width, height] = sizes[size];
  useEffect(() => () => { active.current?.abort(); upload.current++; }, []);

  function clearOutput() {
    setError('');
    setStatus('');
    setVideo(undefined);
    setHasFrame(false);
  }

  function changeSource(value: string) {
    upload.current++;
    clearOutput();
    setSource(value);
  }

  async function readFile(file?: File) {
    if (!file) return;
    const request = ++upload.current;
    clearOutput();
    if (file.size > MAX_HTML_BYTES) {
      setError('Ukuran file maksimal 200 KB.');
      return;
    }
    try {
      const text = await file.text();
      if (request === upload.current) changeSource(text);
    } catch {
      if (request === upload.current) setError('File HTML gagal dibaca.');
    }
  }

  async function run(exportVideo: boolean) {
    const canvas = preview.current;
    if (!canvas || active.current) return;
    upload.current++;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const count = seconds * fps;
    clearOutput();
    setBusy(true);
    setProgress(0);
    setStatus(exportVideo ? 'Mengekspor MP4…' : 'Menyiapkan pratinjau…');
    try {
      await withCanvasScene(source, canvas, signal, fps, count, mode, async (capture) => {
        let last = -1;
        async function render(index: number) {
          if (index === last) return;
          await capture(index);
          last = index;
          if (index === 0) setHasFrame(true);
        }
        if (exportVideo) {
          const result = await exportFixed(canvas, (phase) => render(Math.round(phase * count)),
            seconds, fps, (done) => setProgress(done), true, false, signal, true);
          signal.throwIfAborted();
          setVideo(result);
          setStatus('MP4 siap diunduh.');
        } else {
          const started = performance.now();
          for (let index = 0; index < count; index++) {
            const delay = started + index * 1000 / fps - performance.now();
            if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
            await render(index);
            if (index % 8 === 0) setProgress(index);
          }
          setStatus('Pratinjau selesai.');
        }
        setProgress(count);
      });
    } catch (failure) {
      if (signal.aborted) setStatus('Proses dihentikan.');
      else {
        setStatus('');
        setError(failure instanceof Error ? failure.message : 'Gagal merender HTML.');
      }
    } finally {
      active.current = undefined;
      setBusy(false);
    }
  }

  return <Studio title="HTML → Video">
    <canvas className="html-video-preview" ref={preview} width={width} height={height}
      hidden={!hasFrame || Boolean(url)} aria-label="Pratinjau animasi" />
    {url && <LunarMediaPreview key={url} className="html-video-preview" src={url} label="Hasil MP4" />}
    <label>File HTML<ToolFileInput accept=".html,.htm,text/html" disabled={busy}
      onChange={(event) => { void readFile(event.target.files?.[0]); event.target.value = ''; }} /></label>
    <label>Kode HTML<textarea rows={8} spellCheck={false} maxLength={MAX_HTML_BYTES}
      className="html-video-source" value={source} disabled={busy}
      onChange={(event) => changeSource(event.target.value)} /></label>
    <button type="button" disabled={busy} onClick={() => { setMode('canvas'); changeSource(example); }}>Muat contoh Canvas</button>
    <div className="pair">
      <label>Komposisi<LunarSelect value={mode} disabled={busy} onValueChange={selectedValue => {
        clearOutput();
        setMode(selectedValue === 'document' ? 'document' : 'canvas');
      }}>
        <LunarOption value="canvas">Canvas / WebGL</LunarOption><LunarOption value="document">Dokumen HTML</LunarOption>
      </LunarSelect></label>
      <label>Ukuran<LunarSelect value={size} disabled={busy} onValueChange={selectedValue => {
        clearOutput(); setSize(selectedValue as keyof typeof sizes);
      }}>
        {Object.entries(sizes).map(([id, [w, h]]) => <LunarOption key={id} value={id}>{w} × {h}</LunarOption>)}</LunarSelect></label>
      <label>Durasi<LunarSelect value={seconds} disabled={busy} onValueChange={selectedValue => {
        clearOutput(); setSeconds(Number(selectedValue));
      }}>
        {Array.from({ length: 12 }, (_, index) => index + 1)
          .map((value) => <LunarOption key={value} value={value}>{value} detik</LunarOption>)}</LunarSelect></label>
      <label>FPS<LunarSelect value={fps} disabled={busy} onValueChange={selectedValue => {
        const rate = HTML_VIDEO_FPS.find((value) => value === Number(selectedValue));
        if (rate !== undefined) { clearOutput(); setFps(rate); }
      }}>
        {HTML_VIDEO_FPS.map((value) => <LunarOption key={value} value={value}>{value}</LunarOption>)}</LunarSelect></label>
    </div>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
    {busy && <progress aria-label="Progres render" max={seconds * fps} value={progress} />}
    <div className="pair">
      <button type="button" disabled={busy || !source.trim()} onClick={() => void run(false)}>Pratinjau</button>
      <button className="primary" type="button" disabled={busy || !source.trim()}
        onClick={() => void run(true)}>Ekspor MP4</button>
    </div>
    {busy && <button type="button" onClick={() => active.current?.abort()}>Hentikan</button>}
    {video && <button type="button" onClick={() => save(video, 'lunar-html.mp4')}>Unduh MP4</button>}
  </Studio>;
}
