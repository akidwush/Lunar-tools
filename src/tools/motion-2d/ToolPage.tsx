import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { checkTool } from '../../public/catalog';
import { save, Studio } from '../shared/Local';
import { loadProject, MotionRenderer, roles } from './engine.ts';
import { autoRig } from './rig.ts';
import { defaults } from './physics.ts';
import { pngSequence } from './png-sequence.ts';
import { exportFixed } from './video.ts';
import { partFor, parts, type Options } from './simple.ts';
import type { Binding, Moves, Point, Project, Rig, Role } from './types.ts';
import './styles.css';

const presets = {
  idle: {},
  wind: { wind: 1.7, turbulence: 0.5, motion: 0.85, head: 0.8, wave: 1 },
  strong: { cloth: 1.25, arms: 1.35, accessories: 1.4, wind: 2.55, turbulence: 0.9,
    wave: 1.25, stiffness: 0.4, frequency: 3, flexibility: 0.8 },
  calm: { cloth: 0.5, arms: 0.5, accessories: 0.45, wind: 0.25, turbulence: 0.1,
    motion: 0.45, head: 0.4, breath: 0.65, wave: 0.5 },
} satisfies Record<string, Partial<Options>>;

const presetBase = { ...defaults, cloth: 1, arms: 1, accessories: 1, turn: 0, pitch: 0,
  intensity: 1, blinkSpeed: 1, interval: 5, gazeX: 0, gazeY: 0 };
const parameters = [
  ['motion', 'Ayunan tubuh', 0, 2], ['breath', 'Napas', 0, 2], ['head', 'Kemiringan kepala', 0, 2],
  ['turn', 'Menoleh 2.5D', 0, 2], ['pitch', 'Gerak kepala vertikal', 0, 2],
  ['wind', 'Angin', 0, 3], ['propagation', 'Jeda pangkal ke ujung', 0, 2], ['direction', 'Arah angin', -180, 180],
  ['turbulence', 'Turbulensi', 0, 1], ['stiffness', 'Kekakuan rambut', 0, 1],
  ['flexibility', 'Kelenturan rambut', 0, 1], ['damping', 'Redaman rambut', 0, 1],
  ['inertia', 'Inersia rambut', 0, 2], ['wave', 'Gelombang rambut', 0, 2],
  ['frequency', 'Frekuensi angin', 1, 6], ['gravity', 'Gravitasi rambut', 0, 2],
  ['arms', 'Ayunan lengan', 0, 2], ['cloth', 'Gerak kain', 0, 2], ['accessories', 'Gerak aksesori', 0, 2],
  ['interval', 'Interval kedip', 2, 8], ['blinkSpeed', 'Kecepatan kedip', 0.25, 2],
  ['gazeX', 'Pandangan horizontal', -1, 1], ['gazeY', 'Pandangan vertikal', -1, 1],
] as const;
function isPreset(value: string): value is keyof typeof presets { return Object.hasOwn(presets, value); }
function isRole(value: string): value is Role { return roles.some((role) => role === value); }

async function confirmAccess(signal: AbortSignal) {
  try {
    await checkTool('motion-2d');
  } catch (error) {
    if (error instanceof Error && error.message === 'TOOL_MAINTENANCE') throw Error('Motion 2D sedang maintenance.');
    if (error instanceof Error && error.message === 'TOOL_ACCESS_DENIED') throw Error('Akses Motion 2D tidak diizinkan untuk akun ini.');
    throw Error('Akses Motion 2D tidak dapat diperiksa.');
  }
  signal.throwIfAborted();
}

type Track = 'pivot' | 'bone' | 'joint' | 'target' | 'eye';
type Format = 'webm' | 'mp4' | 'png';
const media = { webm: 'WebM · VP8', mp4: 'MP4 · AVC', png: 'Urutan PNG · ZIP' };
const extensions = { webm: 'webm', mp4: 'mp4', png: 'zip' };

export default function Motion2D() {
  const [project, setProject] = useState<Project>();
  const [rig, setRig] = useState<Rig>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; name: string }>();
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [phase, setPhase] = useState(0);
  const [preset, setPreset] = useState('idle');
  const [options, setOptions] = useState<Partial<Options>>({ blink: true, ...presetBase });
  const [selected, setSelected] = useState(0);
  const [manual, setManual] = useState(false);
  const [track, setTrack] = useState<Track>('pivot');
  const [boneId, setBoneId] = useState(4);
  const [chainId, setChainId] = useState(0);
  const [jointId, setJointId] = useState(2);
  const [eyeId, setEyeId] = useState(0);
  const [format, setFormat] = useState<Format>('webm');
  const [fps, setFps] = useState(30);
  const [exportBg, setExportBg] = useState('clear');
  const [color, setColor] = useState('#e1d8ed');
  const [limit, setLimit] = useState(4096);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const renderer = useRef<MotionRenderer>(null);
  const job = useRef<AbortController>(null);
  const drag = useRef<{ id: number; point: Point }>(null);
  const nowPhase = useRef(0);
  const [draftPoint, setDraftPoint] = useState<Point>();
  const playback = useRef({ options, playing, rig });
  playback.current = { options, playing, rig };

  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => {
    if (!project || !canvas.current || !stage.current) return;
    const element = canvas.current, wrapper = stage.current;
    try {
      const instance = new MotionRenderer(element, { adaptivePreview: true });
      renderer.current = instance;
      let frame = 0;
      let prev = performance.now();
      let lastOptions: Partial<Options> | undefined;
      let lastRig: Rig | undefined;
      let lastPhase = -1;
      let resizePending = true;
      const resize = () => {
        const scale = Math.min(1, 2048 / Math.max(project.w, project.h),
          (wrapper.clientWidth * Math.min(devicePixelRatio, 2)) / project.w);
        const width = Math.max(1, Math.round(project.w * scale)), height = Math.max(1, Math.round(project.h * scale));
        if (element.width !== width || element.height !== height) {
          element.width = width;
          element.height = height;
          resizePending = true;
        }
      };
      const observer = new ResizeObserver(resize);
      resize();
      observer.observe(wrapper);
      function render(time: number) {
        const { playing: moving, options: values, rig: activeRig } = playback.current;
        if (moving) nowPhase.current = (nowPhase.current + Math.min(100, time - prev) / ((values.duration ?? 5) * 1000)) % 1;
        prev = time;
        if (resizePending || lastOptions !== values || lastRig !== activeRig || lastPhase !== nowPhase.current) {
          instance.render(nowPhase.current, { ...values, transparent: true });
          resizePending = false;
          lastOptions = values;
          lastRig = activeRig;
          lastPhase = nowPhase.current;
        }
        frame = requestAnimationFrame(render);
      }
      frame = requestAnimationFrame(render);
      return () => {
        observer.disconnect();
        cancelAnimationFrame(frame);
        instance.dispose();
        renderer.current = null;
      };
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Pratinjau tidak tersedia.');
    }
  }, [project]);
  useEffect(() => {
    if (!rig || !project || !renderer.current) return;
    try {
      renderer.current.setProject(project, rig);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Rig tidak dapat ditampilkan.');
    }
  }, [project, rig]);

  async function importFiles(files: File[]) {
    if (!files.length || busy || job.current) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setError('');
    try {
      await confirmAccess(controller.signal);
      const imported = await loadProject(files.length === 1 && /\.zip$/i.test(files[0].name) ? files[0] : files, controller.signal);
      controller.signal.throwIfAborted();
      const guessed = autoRig(imported);
      setProject(imported);
      setRig(guessed);
      setSelected(guessed.layers.at(-1)?.id ?? 0);
      setBoneId(4);
      setChainId(0);
      setEyeId(0);
      setResult(undefined);
      nowPhase.current = 0;
      setPhase(0);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'ZIP atau PNG tidak dapat dibaca.');
    } finally {
      if (job.current === controller) { job.current = null; setBusy(false); }
    }
  }

  const layer = rig?.layers.find((item) => item.id === selected);
  const chain = layer?.chains[chainId];
  const eye = rig?.eyes[eyeId];
  const bone = rig?.bones[boneId];
  const part = layer && rig ? partFor(layer, rig) : null;
  const position = track === 'pivot' ? layer?.pivot : track === 'bone' ? bone : track === 'eye' ? eye :
    track === 'joint' ? chain?.[jointId] : layer?.targets?.[chainId] ?? chain?.[2];
  const posePoint = draftPoint ?? position;

  function changeOptions(next: Partial<Options>) {
    setOptions((previous) => ({ ...previous, ...next }));
    setPreset('custom');
    setResult(undefined);
  }
  function editLayer(edit: (binding: Binding) => Binding) {
    setRig((previous) => previous && ({ ...previous,
      layers: previous.layers.map((item) => item.id === selected ? edit(item) : item) }));
    setResult(undefined);
  }
  function chooseMove(key: keyof Moves, value: string) {
    const moves = { ...rig?.simple };
    if (!value) delete moves[key];
    switch (key) {
      case 'hair': if (value === 'breeze' || value === 'gust' || value === 'still') moves.hair = value; break;
      case 'head': if (value === 'turn' || value === 'nod' || value === 'tilt' || value === 'still') moves.head = value; break;
      case 'eye': if (value === 'slow' || value === 'double' || value === 'still') moves.eye = value; break;
      case 'mouth': if (value === 'speak' || value === 'smile' || value === 'still') moves.mouth = value; break;
      case 'body': if (value === 'breathe' || value === 'sway' || value === 'still') moves.body = value; break;
      case 'arm': if (value === 'relax' || value === 'wave' || value === 'still') moves.arm = value; break;
      case 'cloth': if (value === 'soft' || value === 'flutter' || value === 'still') moves.cloth = value; break;
      case 'accessory': if (value === 'swing' || value === 'bounce' || value === 'still') moves.accessory = value; break;
    }
    setRig((previous) => previous && ({ ...previous, simple: moves }));
    setResult(undefined);
  }

  function putPoint(point: Point) {
    if (!position) return;
    if (track === 'pivot') editLayer((item) => ({ ...item, pivot: point }));
    if (track === 'joint' || track === 'target') editLayer((item) => track === 'joint'
      ? { ...item, chains: item.chains.map((path, i) => i === chainId ? path.map((p, j) => j === jointId ? point : p) : path) }
      : { ...item, targets: item.chains.map((_, i) => i === chainId ? point : item.targets?.[i] ?? null) });
    if (track === 'bone') setRig((old) => old && ({ ...old, bones: old.bones.map((b, i) => i === boneId ? { ...b, ...point } : b) }));
    if (track === 'eye') setRig((old) => old && ({ ...old, eyes: old.eyes.map((e, i) => i === eyeId
      ? { ...e, dx: e.dx + point.x - e.x, dy: e.dy + point.y - e.y, ...point } : e) }));
    setResult(undefined);
  }

  function pointFrom(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (!project) return { x: 0, y: 0 };
    const norm = (n: number) => Math.max(0, Math.min(1, n));
    return { x: Math.round(norm((event.clientX - box.left) / box.width) * project.w),
      y: Math.round(norm((event.clientY - box.top) / box.height) * project.h) };
  }

  async function exportVideo() {
    if (!project || !rig || busy || job.current) return;
    const controller = new AbortController();
    job.current = controller;
    const signal = controller.signal;
    setBusy(true);
    setError('');
    setProgress(0);
    setResult(undefined);
    const out = document.createElement('canvas');
    const scale = Math.min(1, limit / Math.max(project.w, project.h));
    out.width = Math.max(1, Math.round(project.w * scale));
    out.height = Math.max(1, Math.round(project.h * scale));
    let encoder: MotionRenderer | undefined;
    try {
      await confirmAccess(signal);
      encoder = new MotionRenderer(out, { adaptivePreview: true });
      if (encoder.g.drawingBufferWidth !== out.width || encoder.g.drawingBufferHeight !== out.height) {
        throw Error('GPU tidak mendukung resolusi ekspor ini. Pilih ukuran lebih kecil.');
      }
      encoder.setProject(project, rig);
      const transparent = exportBg === 'clear';
      const hex = exportBg === 'chroma' ? '00ff00' : color.slice(1);
      const component = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
      const outOptions: Partial<Options> = { ...options, rest: false, transparent,
        background: [component(0), component(2), component(4)] };
      const draw = (at: number) => encoder?.render(at, outOptions);
      const update = (done: number, total: number) => setProgress((done + 1) / total);
      const seconds = options.duration ?? 5;
      const blob = format === 'png'
        ? await pngSequence(out, draw, seconds, fps, update, signal)
        : await exportFixed(out, draw, seconds, fps, update, format === 'mp4', transparent, signal);
      signal.throwIfAborted();
      setResult({ blob, name: 'motion-2d.' + extensions[format] });
    } catch (failure) {
      if (!signal.aborted) setError(failure instanceof Error ? failure.message : 'Ekspor gagal.');
    } finally {
      encoder?.dispose();
      encoder?.g.getExtension('WEBGL_lose_context')?.loseContext();
      out.width = out.height = 1;
      if (job.current === controller) {
        job.current = null;
        setProgress(undefined);
        setBusy(false);
      }
    }
  }

  return (
    <Studio title="Motion 2D">
      <label>ZIP layer atau PNG transparan
        <input type="file" multiple accept=".zip,.png,application/zip,image/png" disabled={busy}
          onChange={(event) => { void importFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
      </label>
      {project && rig && (
        <>
          <div ref={stage} className="motion-stage" style={{ aspectRatio: project.w + ' / ' + project.h }}
            data-editing={manual && options.rest && !!posePoint}
            onPointerDown={(event) => {
              if (busy || !manual || !options.rest || !posePoint || event.button !== 0) return;
              const point = pointFrom(event);
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { id: event.pointerId, point };
              setDraftPoint(point);
            }}
            onPointerMove={(event) => {
              if (drag.current?.id !== event.pointerId) return;
              const point = pointFrom(event);
              drag.current.point = point;
              setDraftPoint(point);
            }}
            onPointerUp={(event) => {
              if (drag.current?.id !== event.pointerId) return;
              putPoint(drag.current.point);
              drag.current = null;
              setDraftPoint(undefined);
            }}
            onPointerCancel={() => { drag.current = null; setDraftPoint(undefined); }}>
            <canvas ref={canvas} aria-label="Pratinjau Motion 2D" />
            {manual && options.rest && posePoint && (
              <span aria-hidden="true" className="motion-point"
                style={{ left: posePoint.x / project.w * 100 + '%', top: posePoint.y / project.h * 100 + '%' }} />
            )}
          </div>
          <p>{project.w} × {project.h} px · {project.layers.length} layer</p>
          <fieldset disabled={busy}>
            <div className="pair">
              <button type="button" onClick={() => {
                if (playing) setPhase(nowPhase.current);
                setPlaying(!playing);
              }}>{playing ? 'Jeda' : 'Putar'}</button>
              <button type="button" aria-pressed={manual} onClick={() => setManual(!manual)}>Rig manual</button>
            </div>
            <label>Posisi putar
              <input type="range" min="0" max="1" step="0.01" value={phase} onChange={(event) => {
                const value = Number(event.target.value);
                setPlaying(false); nowPhase.current = value; setPhase(value);
              }} />
            </label>
            <div className="pair">
              <label>Preset
                <select value={preset} onChange={(event) => {
                  const value = event.target.value;
                  if (!isPreset(value)) return;
                  setPreset(value);
                  setOptions((old) => ({ ...old, ...presetBase, ...presets[value], duration: old.duration ?? 5 }));
                  setResult(undefined);
                }}>
                  <option value="idle">Santai</option><option value="wind">Angin</option>
                  <option value="strong">Kuat</option><option value="calm">Tenang</option>
                  <option value="custom" disabled>Kustom</option>
                </select>
              </label>
              <label>Layer
                <select value={selected} onChange={(event) => {
                  setSelected(Number(event.target.value)); setChainId(0); setJointId(0);
                }}>
                  {[...rig.layers].reverse().map((item) => <option key={item.id} value={item.id}>{project.layers[item.id].name}</option>)}
                </select>
              </label>
            </div>
            {layer && (
              <div className="pair">
                <label className="check"><input type="checkbox" checked={layer.visible}
                  onChange={(event) => { const visible = event.target.checked; editLayer((item) => ({ ...item, visible })); }} />Tampilkan layer</label>
                {part && <label>Gerak {parts[part].name.toLowerCase()}
                  <select value={rig.simple?.[part] ?? ''} onChange={(event) => chooseMove(part, event.target.value)}>
                    <option value="">Ikuti preset</option>
                    {Object.entries(parts[part].moves).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
                  </select>
                </label>}
              </div>
            )}
            {manual && layer && (
              <>
                <div className="pair">
                  <label className="check">
                    <input type="checkbox" checked={!!options.rest} onChange={(event) => changeOptions({ rest: event.target.checked })} />Pose dasar
                  </label>
                  <label>Tipe layer
                    <select value={layer.role} onChange={(event) => {
                      const role = event.target.value;
                      if (!isRole(role)) return;
                      const overrides = project.layers.map((l) => l.id === selected ? role : rig.layers.find((c) => c.id === l.id)?.role);
                      const updated = autoRig(project, overrides).layers[selected];
                      editLayer((item) => ({ ...item, ...updated, visible: item.visible }));
                      setChainId(0); setJointId(0);
                    }}>
                      {roles.map((role) => <option key={role}>{role}</option>)}
                    </select>
                  </label>
                  <label>Ikatan tulang
                    <select value={layer.bind} onChange={(event) => {
                      const bind = Number(event.target.value); editLayer((item) => ({ ...item, bind }));
                    }}>
                      <option value="-1">Bobot tubuh</option>
                      {rig.bones.map((b, i) => <option key={i} value={i}>{b.name}</option>)}
                    </select>
                  </label>
                  <label>Titik rig
                    <select value={track} onChange={(event) => {
                      const value = event.target.value;
                      if (value === 'pivot' || value === 'bone' || value === 'joint' || value === 'target' || value === 'eye') setTrack(value);
                    }}>
                      <option value="pivot">Pivot layer</option><option value="bone">Tulang</option>
                      <option value="joint" disabled={!layer.chains.length}>Sendi rantai</option>
                      <option value="target" disabled={layer.role !== 'arm' || !chain}>Target pergelangan IK</option>
                      <option value="eye" disabled={!rig.eyes.length}>Titik mata</option>
                    </select>
                  </label>
                </div>
                {track === 'bone' && <div className="pair">
                  <label>Tulang aktif
                    <select value={boneId} onChange={(event) => setBoneId(Number(event.target.value))}>
                      {rig.bones.map((b, i) => <option key={i} value={i}>{b.name}</option>)}
                    </select>
                  </label>
                  <button type="button" disabled={!bone || rig.bones.length >= 64} onClick={() => {
                    if (!bone) return;
                    const index = rig.bones.length;
                    setRig({ ...rig, bones: [...rig.bones, { name: 'Bone ' + (index + 1), parent: boneId,
                      x: bone.x, y: Math.min(project.h, bone.y + project.h * 0.05) }] });
                    setBoneId(index); setResult(undefined);
                  }}>Tambah tulang anak</button>
                </div>}
                {(track === 'joint' || track === 'target') && !!layer.chains.length && <div className="pair">
                  <label>Rantai
                    <select value={chainId} onChange={(event) => { setChainId(Number(event.target.value)); setJointId(track === 'target' ? 2 : 0); }}>
                      {layer.chains.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
                    </select>
                  </label>
                  {track === 'joint' && <label>Sendi
                    <select value={jointId} onChange={(event) => setJointId(Number(event.target.value))}>
                      {chain?.map((_, i) => <option key={i} value={i}>{layer.role === 'arm' ? ['Bahu', 'Siku', 'Pergelangan'][i] : i + 1}</option>)}
                    </select>
                  </label>}
                  {track === 'target' && <button type="button" disabled={!layer.targets?.[chainId]}
                    onClick={() => editLayer((item) => ({ ...item, targets: item.chains.map((_, i) => i === chainId ? null : item.targets?.[i] ?? null) }))}>Reset target</button>}
                </div>}
                {track === 'eye' && <label>Mata
                  <select value={eyeId} onChange={(event) => setEyeId(Number(event.target.value))}>
                    {rig.eyes.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
                  </select>
                </label>}
                {position && <div className="pair">
                  <label>Posisi X · {Math.round(position.x)}
                    <input type="range" min="0" max={project.w} value={position.x}
                      onChange={(event) => putPoint({ x: Number(event.target.value), y: position.y })} />
                  </label>
                  <label>Posisi Y · {Math.round(position.y)}
                    <input type="range" min="0" max={project.h} value={position.y}
                      onChange={(event) => putPoint({ x: position.x, y: Number(event.target.value) })} />
                  </label>
                </div>}
              </>
            )}
            <details>
              <summary>Gerak</summary>
              <div className="pair">
                <label className="check"><input type="checkbox" checked={options.blink ?? true}
                  onChange={(event) => changeOptions({ blink: event.target.checked })} />Kedip</label>
                <label className="check"><input type="checkbox" checked={!!options.tracking}
                  onChange={(event) => changeOptions({ tracking: event.target.checked })} />Pandangan mengikuti gerak</label>
                <label>Ekspresi
                  <select value={options.expression ?? 'neutral'} onChange={(event) => changeOptions({ expression: event.target.value })}>
                    <option value="neutral">Netral</option><option value="happy">Senang</option>
                    <option value="surprised">Terkejut</option><option value="sleepy">Mengantuk</option>
                  </select>
                </label>
                {parameters.map(([key, label, min, max]) => <label key={key}>{label} · {options[key]}
                  <input type="range" min={min} max={max} step={key === 'direction' || key === 'frequency' ? 1 : 0.05}
                    value={options[key] ?? presetBase[key]} onChange={(event) => changeOptions({ [key]: Number(event.target.value) })} />
                </label>)}
              </div>
            </details>
            <details>
              <summary>Ekspor</summary>
              <div className="pair">
                <label>Format
                  <select value={format} onChange={(event) => {
                    const value = event.target.value;
                    if (value !== 'webm' && value !== 'mp4' && value !== 'png') return;
                    setFormat(value); setResult(undefined);
                    if (value === 'mp4' && exportBg === 'clear') setExportBg('solid');
                  }}>
                    {Object.entries(media).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
                  </select>
                </label>
                <label>Latar ekspor
                  <select value={exportBg} onChange={(event) => { setExportBg(event.target.value); setResult(undefined); }}>
                    <option value="clear" disabled={format === 'mp4'}>Transparan</option>
                    <option value="solid">Warna pilihan</option><option value="chroma">Hijau · Chroma Key</option>
                  </select>
                </label>
                {exportBg === 'solid' && <label>Warna latar
                  <input type="color" value={color} onChange={(event) => { setColor(event.target.value); setResult(undefined); }} />
                </label>}
                <label>Durasi
                  <select value={options.duration ?? 5} onChange={(event) => changeOptions({ duration: Number(event.target.value) })}>
                    {[4, 5, 6].map((seconds) => <option key={seconds} value={seconds}>{seconds} detik</option>)}
                  </select>
                </label>
                <label>FPS
                  <select value={fps} onChange={(event) => { setFps(Number(event.target.value)); setResult(undefined); }}>
                    <option value={30}>30 FPS</option><option value={60}>60 FPS</option>
                  </select>
                </label>
                <label>Resolusi ekspor
                  <select value={limit} onChange={(event) => { setLimit(Number(event.target.value)); setResult(undefined); }}>
                    <option value={4096}>Ukuran dokumen</option><option value={2048}>Sisi terpanjang 2048 px</option>
                    <option value={1080}>Sisi terpanjang 1080 px</option>
                  </select>
                </label>
              </div>
            </details>
            <button type="button" className="primary" onClick={() => void exportVideo()}>Buat ekspor</button>
          </fieldset>
        </>
      )}
      {busy && <div>
        <progress value={progress} aria-label={progress === undefined ? 'Membaca layer' : 'Mengekspor frame'} />
        <button type="button" onClick={() => job.current?.abort()}>Batalkan</button>
      </div>}
      {result && <button type="button" onClick={() => save(result.blob, result.name)}>Unduh {result.name}</button>}
      {error && <p role="alert">{error}</p>}
    </Studio>
  );
}
