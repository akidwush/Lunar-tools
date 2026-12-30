import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { checkTool } from '../../public/catalog';
import { save, Studio } from '../shared/Local';
import { loadProject, MotionRenderer, roles } from './engine.ts';
import { autoRig, clamp } from './rig.ts';
import { defaults } from './physics.ts';
import { pngSequence } from './png-sequence.ts';
import { exportFixed } from './video.ts';
import { isMove, partFor, parts, type Options } from './simple.ts';
import type { Binding, Moves, Point, Project, Rig, Role } from './types.ts';
import { MAX_RIG_BYTES, readRig } from './rig-file.ts';
import { emptyHistory, rigHistory } from './rig-history.ts';
import { matchesAdvice, recommend } from './assistant.ts';
import { PreviewBudget, PreviewRun, previewScale } from './preview-budget';
import MotionStage, { fittedView, focusView, zoomView } from './MotionStage';
import LayerPicker from './LayerPicker';
import { recordCompatible } from './record-compatible.ts';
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
  signal.throwIfAborted();
  let onAbort: (() => void) | undefined;
  try {
    const cancelled = new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    await Promise.race([checkTool('motion-2d'), cancelled]);
    signal.throwIfAborted();
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof Error && error.message === 'TOOL_MAINTENANCE') throw Error('Motion 2D sedang maintenance.');
    if (error instanceof Error && error.message === 'TOOL_ACCESS_DENIED') throw Error('Akses Motion 2D tidak diizinkan untuk akun ini.');
    throw Error('Akses Motion 2D tidak dapat diperiksa.');
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

type Track = 'pivot' | 'bone' | 'joint' | 'target' | 'eye';
type Format = 'webm' | 'mp4' | 'png' | 'compatible';
const media = { webm: 'WebM · VP8', mp4: 'MP4 · AVC', png: 'PNG · ZIP', compatible: 'Kompatibel' };
const extensions = { webm: 'webm', mp4: 'mp4', png: 'zip' };
const armJoints = ['bahu', 'siku', 'pergelangan'];

function moveRigPoint(rig: Rig, track: Track, layerId: number, boneId: number, eyeId: number,
  chainId: number, jointId: number, point: Point): Rig {
  if (track === 'bone') return { ...rig, bones: rig.bones.map((bone, i) => i === boneId ? { ...bone, ...point } : bone) };
  if (track === 'eye') return { ...rig, eyes: rig.eyes.map((eye, i) => i === eyeId ? {
    ...eye, dx: Math.max(-4096, Math.min(4096, eye.dx + point.x - eye.x)),
    dy: Math.max(-4096, Math.min(4096, eye.dy + point.y - eye.y)), ...point,
  } : eye) };
  return { ...rig, layers: rig.layers.map((binding) => {
    if (binding.id !== layerId) return binding;
    if (track === 'pivot') return { ...binding, pivot: point };
    if (track === 'joint') return { ...binding, chains: binding.chains.map((path, i) =>
      i === chainId ? path.map((joint, j) => j === jointId ? point : joint) : path) };
    return { ...binding, targets: binding.chains.map((_, i) => i === chainId ? point : binding.targets?.[i] ?? null) };
  }) };
}

type PreviewReport = NonNullable<ReturnType<PreviewRun['record']>> & ReturnType<MotionRenderer['diagnostics']> & {
  viewport: [number, number];
  dpr: number;
  source: [number, number];
  layers: number;
  settings: Partial<Options>;
};
type Measurement = { status: 'idle' | 'running' | 'cancelled' } | { status: 'complete'; report: PreviewReport };

export default function Motion2D() {
  const [project, setProject] = useState<Project>();
  const [history, dispatch] = useReducer(rigHistory, emptyHistory);
  const { rig } = history;
  const baseRig = useRef<Rig>(undefined);
  const [view, setView] = useState(fittedView);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; name: string }>();
  const [measurement, setMeasurement] = useState<Measurement>({ status: 'idle' });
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
  const rangeGesture = useRef<string>(undefined);
  const nowPhase = useRef(0);
  const running = useRef<{ run: PreviewRun; rig: Rig; options: Partial<Options> }>(null);
  const [draftPoint, setDraftPoint] = useState<Point>();
  const [placement, setPlacement] = useState<{ id: number; chain: number; points: Point[] }>();
  const boneIndex = Math.min(boneId, (rig?.bones.length ?? 1) - 1);
  const eyeIndex = Math.min(eyeId, (rig?.eyes.length ?? 0) - 1);
  const layer = rig?.layers.find((item) => item.id === selected);
  const chainIndex = Math.min(chainId, (layer?.chains.length ?? 0) - 1);
  const chain = layer?.chains[chainIndex];
  const jointIndex = Math.min(jointId, (chain?.length ?? 0) - 1);
  const eye = rig?.eyes[eyeIndex];
  const bone = rig?.bones[boneIndex];
  const pointTrack = (track === 'target' && (layer?.role !== 'arm' || !chain)) ||
    (track === 'joint' && !chain) || (track === 'eye' && !eye) ? 'pivot' : track;
  const part = layer && rig ? partFor(layer, rig) : null;
  const position = pointTrack === 'pivot' ? layer?.pivot : pointTrack === 'bone' ? bone : pointTrack === 'eye' ? eye :
    pointTrack === 'joint' ? chain?.[jointIndex] : layer?.targets?.[chainIndex] ?? chain?.[2];
  const posePoint = draftPoint ?? position;
  const liveRig = useMemo(() => rig && draftPoint
    ? moveRigPoint(rig, pointTrack, selected, boneIndex, eyeIndex, chainIndex, jointIndex, draftPoint)
    : rig, [rig, draftPoint, pointTrack, selected, boneIndex, eyeIndex, chainIndex, jointIndex]);
  const playback = useRef({ options, playing, rig: liveRig, editing: manual });
  useLayoutEffect(() => {
    playback.current = { options, playing, rig: liveRig, editing: manual };
  }, [options, playing, liveRig, manual]);
  function stopMeasurement() {
    if (!running.current) return;
    running.current = null;
    setMeasurement({ status: 'cancelled' });
  }

  function measurePreview() {
    if (running.current) {
      stopMeasurement();
      return;
    }
    if (!rig || !renderer.current || job.current || document.hidden) return;
    setManual(false);
    setDraftPoint(undefined);
    setPlacement(undefined);
    setPlaying(true);
    running.current = { run: new PreviewRun(), rig, options };
    setMeasurement({ status: 'running' });
  }

  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => {
    if (!project || !canvas.current || !stage.current) return;
    const source = project;
    const element = canvas.current, wrapper = stage.current;
    try {
      const instance = new MotionRenderer(element, { adaptivePreview: true });
      renderer.current = instance;
      let frame = 0;
      let prev = performance.now();
      let lastOptions: Partial<Options> | undefined;
      let lastRig: Rig | undefined;
      let lastPhase = -1;
      let nextFrame = 0;
      let resizePending = true;
      let ready = false;
      const budget = new PreviewBudget();
      const mobile = matchMedia('(max-width: 768px), (pointer: coarse)');
      let wrapperWidth = wrapper.clientWidth;
      const resize = () => {
        const { playing, editing } = playback.current;
        const displayScale = wrapperWidth / source.w;
        const useBudget = mobile.matches || Math.max(source.w, source.h) > 2048;
        const density = useBudget ? previewScale(displayScale, devicePixelRatio, budget.quality, editing || !playing)
          : Math.min(1, displayScale * Math.min(devicePixelRatio, 2));
        const scale = Math.min(2048 / Math.max(source.w, source.h), density);
        const width = Math.max(1, Math.round(project.w * scale)), height = Math.max(1, Math.round(project.h * scale));
        if (element.width !== width || element.height !== height) {
          element.width = width;
          element.height = height;
          resizePending = true;
        }
      };
      const observer = new ResizeObserver(() => { wrapperWidth = wrapper.clientWidth; resize(); });
      resize();
      observer.observe(wrapper);
      const resetBudget = () => {
        budget.reset();
        nextFrame = 0;
        if (document.hidden) stopMeasurement();
      };
      document.addEventListener('visibilitychange', resetBudget);
      function render(time: number) {
        const { playing: moving, options: values, rig: activeRig, editing } = playback.current;
        const measurement = running.current;
        const hidden = document.hidden;
        if (measurement && (!moving || editing || job.current || hidden ||
            measurement.options !== values || measurement.rig !== activeRig)) stopMeasurement();
        const sample = running.current;
        const start = sample ? performance.now() : 0;
        const useBudget = moving && !editing && !hidden && (mobile.matches || Math.max(source.w, source.h) > 2048);
        if (!useBudget) budget.reset();
        resize();
        if (moving) nowPhase.current = (nowPhase.current + Math.min(100, time - prev) / ((values.duration ?? 5) * 1000)) % 1;
        prev = time;
        const rigChanged = lastRig !== activeRig;
        if (rigChanged && activeRig) {
          // Rebuild before drawing so a paused preview never marks old buffers as current.
          lastRig = activeRig;
          try {
            instance.setProject(source, activeRig);
            ready = true;
          } catch (failure) {
            ready = false;
            setError(failure instanceof Error ? failure.message : 'Rig tidak dapat ditampilkan.');
          }
        }
        const dirty = resizePending || lastOptions !== values || rigChanged;
        if (ready && (dirty || (lastPhase !== nowPhase.current && (!moving || time >= nextFrame - 1)))) {
          const step = 1000 / 60;
          nextFrame = dirty || time - nextFrame >= step ? time + step : nextFrame + step;
          instance.render(nowPhase.current, { ...values, transparent: true });
          if (useBudget) budget.sample(time);
          if (sample) {
            const result = sample.run.record(start, performance.now() - start, element);
            if (result) {
              running.current = null;
              setMeasurement({ status: 'complete', report: {
                ...result, ...instance.diagnostics(), viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
                source: [source.w, source.h], layers: source.layers.length, settings: { ...values },
              } });
            }
          }
          resizePending = false;
          lastOptions = values;
          lastPhase = nowPhase.current;
        }
        frame = requestAnimationFrame(render);
      }
      frame = requestAnimationFrame(render);
      return () => {
        observer.disconnect();
        document.removeEventListener('visibilitychange', resetBudget);
        cancelAnimationFrame(frame);
        running.current = null;
        instance.dispose();
        renderer.current = null;
      };
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Pratinjau tidak tersedia.');
    }
  }, [project]);
  async function importFiles(files: File[]) {
    if (!files.length || busy || job.current) return;
    stopMeasurement();
    setMeasurement({ status: 'idle' });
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
      baseRig.current = guessed;
      dispatch({ type: 'load-project', rig: guessed });
      setView(fittedView);
      setDraftPoint(undefined);
      setPlacement(undefined);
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

  function updateRig(change: (current: Rig) => Rig, group?: string) {
    dispatch({ type: 'edit', change, group });
    setResult(undefined);
  }

  function editLayer(edit: (binding: Binding) => Binding) {
    updateRig((previous) => ({ ...previous,
      layers: previous.layers.map((item) => item.id === selected ? edit(item) : item) }));
  }

  function changeOptions(next: Partial<Options>) {
    setOptions((previous) => ({ ...previous, ...next }));
    setPreset('custom');
    setResult(undefined);
  }

  function chooseMove(key: keyof Moves, value: string) {
    if (value && !isMove(key, value)) return;
    updateRig((old) => {
      const simple = { ...old.simple, [key]: value };
      if (!value) delete simple[key];
      return { ...old, simple };
    });
  }

  function putPoint(point: Point) {
    if (!position || (pointTrack !== 'target' && point.x === position.x && point.y === position.y)) return;
    updateRig((old) => moveRigPoint(old, pointTrack, selected, boneIndex, eyeIndex, chainIndex, jointIndex, point),
      rangeGesture.current);
  }

  function endRangeGesture() {
    if (rangeGesture.current === undefined) return;
    rangeGesture.current = undefined;
    dispatch({ type: 'end-edit' });
  }

  function chooseLayer(id: number) {
    setPlacement(undefined);
    setSelected(id);
    setChainId(0);
    setJointId(0);
  }

  function moveLayer(direction: number) {
    updateRig((old) => {
      const layers = [...old.layers];
      const index = layers.findIndex((item) => item.id === selected);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= layers.length) return old;
      [layers[next], layers[index]] = [layers[index], layers[next]];
      return { ...old, layers };
    });
  }

  function changeRole(role: Role, advice?: ReturnType<typeof recommend>) {
    if (!project || !rig || !layer) return;
    setPlacement(undefined);
    const overrides = project.layers.map((l) => l.id === selected ? role : rig.layers.find((c) => c.id === l.id)?.role);
    const auto = role !== layer.role ? autoRig(project, overrides) : undefined;
    const previousAuto = auto && autoRig(project, project.layers.map((l) => rig.layers.find((c) => c.id === l.id)?.role));
    updateRig((old) => ({
      ...old,
      ...(auto && previousAuto ? {
        body: auto.body, face: auto.face, evidence: auto.evidence,
        eyes: role === 'eye' || layer.role === 'eye' ? auto.eyes : old.eyes,
        bones: old.bones.map((bone, i) => i < 5 && JSON.stringify(bone) === JSON.stringify(previousAuto.bones[i])
          ? auto.bones[i] : bone),
      } : {}),
      layers: old.layers.map((item) => {
        if (item.id !== selected) return item;
        const binding = auto ? { ...auto.layers[selected], visible: item.visible } : item;
        return advice ? { ...binding, bind: advice.bind ?? binding.bind, fabric: advice.fabric ?? binding.fabric,
          followFace: advice.followFace ?? binding.followFace } : binding;
      }),
    }));
    setChainId(0);
    setJointId(0);
  }

  async function importRig(file: File) {
    if (!baseRig.current || busy || job.current) return;
    const base = baseRig.current;
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    setError('');
    try {
      if (file.size > MAX_RIG_BYTES) throw Error('Rig JSON melebihi 1 MiB.');
      await confirmAccess(controller.signal);
      const incoming = readRig(await file.text(), base);
      controller.signal.throwIfAborted();
      setPlacement(undefined);
      updateRig(() => incoming);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Rig tidak dapat dibaca.');
    } finally {
      if (job.current === controller) { job.current = null; setBusy(false); }
    }
  }

  const layerOrder = rig?.layers.findIndex((item) => item.id === selected) ?? -1;
  const originalLayer = baseRig.current?.layers.find((item) => item.id === selected);
  const advice = useMemo(() => project && rig && manual && originalLayer
    ? recommend(project.layers[selected], originalLayer, rig) : undefined, [project, rig, manual, originalLayer, selected]);

  function focusJoint(index: number) {
    if (!rig || !project) return;
    const joint = rig.bones[index];
    const spacing = Math.min(...rig.bones.slice(0, 5).filter((bone) => bone !== joint)
      .map((bone) => Math.hypot(joint.x - bone.x, joint.y - bone.y)));
    const fit = (stage.current?.clientWidth || project.w) / project.w;
    setManual(true);
    setTrack('bone');
    setBoneId(index);
    setView(focusView(joint, project, clamp(52 / (fit * Math.max(1, spacing)), 1.5, 12)));
    stage.current?.scrollIntoView({ block: 'center' });
  }

  function pickStage(point: Point) {
    if (!placement || !project) {
      const hit = renderer.current?.pick(point.x, point.y)[0];
      if (hit !== undefined) chooseLayer(hit);
      return;
    }
    if (point.x < 0 || point.y < 0 || point.x > project.w || point.y > project.h) {
      setError('Ketuk di dalam kanvas.');
      return;
    }
    if (placement.points.some((p) => Math.hypot(p.x - point.x, p.y - point.y) < 1)) {
      setError('Pilih titik sendi yang berbeda.');
      return;
    }
    setError('');
    const points = [...placement.points, point];
    if (points.length < 3) {
      setPlacement({ ...placement, points });
      return;
    }
    updateRig((old) => ({ ...old, layers: old.layers.map((item) => item.id === placement.id && item.role === 'arm' ? {
      ...item, chains: item.chains.map((path, i) => i === placement.chain ? points : path),
      targets: item.targets?.map((target, i) => i === placement.chain ? null : target),
    } : item) }));
    setPlacement(undefined);
    setTrack('joint');
    setJointId(2);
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
      const transparent = exportBg === 'clear' && format !== 'compatible';
      const hex = exportBg === 'chroma' ? '00ff00' : color.slice(1);
      const component = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
      const outOptions: Partial<Options> = { ...options, rest: false, transparent,
        background: [component(0), component(2), component(4)] };
      const draw = (at: number) => encoder?.render(at, outOptions);
      const update = (done: number, total: number) => setProgress((done + 1) / total);
      const seconds = options.duration ?? 5;
      let blob: Blob;
      let extension: string;
      if (format === 'compatible') {
        blob = await recordCompatible(out, draw, seconds, fps, (elapsed, duration) => setProgress(elapsed / duration), signal);
        extension = blob.type.startsWith('video/mp4') ? 'mp4' : 'webm';
      } else {
        blob = format === 'png' ? await pngSequence(out, draw, seconds, fps, update, signal)
          : await exportFixed(out, draw, seconds, fps, update, format === 'mp4', transparent, signal);
        extension = extensions[format];
      }
      signal.throwIfAborted();
      setResult({ blob, name: 'motion-2d.' + extension });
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
        <ToolFileInput name="assets" multiple accept=".zip,.png,application/zip,image/png" disabled={busy}
          onChange={(event) => { void importFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
      </label>
      {project && rig && (
        <>
          <MotionStage key={rig.source} project={project} stage={stage} canvas={canvas}
            view={view} setView={setView} handle={manual && !placement ? posePoint : undefined}
            markers={placement?.points} disabled={busy} onPreview={setDraftPoint} onCommit={putPoint} onPick={pickStage} />
          {placement && <div className="pair">
            <p role="status">Ketuk {armJoints[placement.points.length]} · {placement.points.length + 1}/3</p>
            <button type="button" onClick={() => { setPlacement(undefined); setError(''); }}>Batal penempatan</button>
          </div>}
          <div className="motion-zoom">
            <button type="button" disabled={busy} onClick={() => setView(zoomView(view, 0.8))} aria-label="Perkecil pratinjau">−</button>
            <button type="button" disabled={busy} onClick={() => setView(fittedView)} aria-label="Paskan pratinjau">
              {Math.round(view.scale * 100)}%
            </button>
            <button type="button" disabled={busy} onClick={() => setView(zoomView(view, 1.25))} aria-label="Perbesar pratinjau">+</button>
          </div>
          <p>{project.w} × {project.h} px · {project.layers.length} layer</p>
          <fieldset disabled={busy}>
            <div className="pair">
              <button type="button" disabled={!history.past.length} onClick={() => {
                setPlacement(undefined); dispatch({ type: 'undo' }); setResult(undefined);
              }}>Urungkan</button>
              <button type="button" disabled={!history.future.length} onClick={() => {
                setPlacement(undefined); dispatch({ type: 'redo' }); setResult(undefined);
              }}>Ulangi</button>
            </div>
            <details>
              <summary>File rig</summary>
              <div className="motion-rig-file">
                <label>Muat rig JSON
                  <ToolFileInput name="rig" accept=".json,application/json" onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void importRig(file);
                  }} />
                </label>
                <button type="button" onClick={() => save(new Blob([JSON.stringify(rig)], { type: 'application/json' }), 'rig.json')}>Simpan rig</button>
              </div>
            </details>
            <div className="pair">
              <button type="button" onClick={() => {
                if (playing) setPhase(nowPhase.current);
                setPlaying(!playing);
              }}>{playing ? 'Jeda' : 'Putar'}</button>
              <button type="button" aria-pressed={manual} onClick={() => { setPlacement(undefined); setManual(!manual); }}>Rig manual</button>
            </div>
            <details>
              <summary>Kinerja pratinjau</summary>
              <div className="motion-rig-file">
                <button type="button" onClick={measurePreview}>
                  {measurement.status === 'running' ? 'Batalkan uji' : 'Uji 10 detik'}
                </button>
                {measurement.status === 'running' && <p role="status">Mengukur pratinjau…</p>}
                {measurement.status === 'cancelled' && <p role="status">Pengukuran dihentikan.</p>}
                {measurement.status === 'complete' && <>
                  <p role="status">
                    {measurement.report.fps.toFixed(1)} FPS · interval P95 {measurement.report.interval.p95Ms.toFixed(1)} ms
                  </p>
                  <button type="button" onClick={() => {
                    save(new Blob([JSON.stringify(measurement.report, null, 2)], { type: 'application/json' }),
                      'motion-2d-benchmark.json');
                  }}>Unduh laporan pratinjau</button>
                </>}
              </div>
            </details>
            <label>Posisi putar
              <input type="range" min="0" max="1" step="0.01" value={phase} onChange={(event) => {
                const value = Number(event.target.value);
                setPlaying(false); nowPhase.current = value; setPhase(value);
              }} />
            </label>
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
            <LayerPicker project={project} rig={rig} selected={selected} onChoose={chooseLayer}/>
            {layer && (
              <div className="pair">
                <button type="button" disabled={layerOrder >= rig.layers.length - 1}
                  onClick={() => moveLayer(1)}>Majukan layer</button>
                <button type="button" disabled={layerOrder <= 0}
                  onClick={() => moveLayer(-1)}>Mundurkan layer</button>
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
                      if (role !== layer.role) changeRole(role);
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
                    <select value={pointTrack} onChange={(event) => {
                      const value = event.target.value;
                      if (value === 'pivot' || value === 'bone' || value === 'joint' || value === 'target' || value === 'eye') setTrack(value);
                    }}>
                      <option value="pivot">Pivot layer</option><option value="bone">Tulang</option>
                      <option value="joint" disabled={!layer.chains.length}>Sendi rantai</option>
                      <option value="target" disabled={layer.role !== 'arm' || !chain}>Pergelangan IK</option>
                      <option value="eye" disabled={!rig.eyes.length}>Titik mata</option>
                    </select>
                  </label>
                </div>
                {pointTrack === 'bone' && <div className="pair">
                  <label>Tulang aktif
                    <select value={boneIndex} onChange={(event) => setBoneId(Number(event.target.value))}>
                      {rig.bones.map((b, i) => <option key={i} value={i}>{b.name}</option>)}
                    </select>
                  </label>
                  <button type="button" disabled={!bone || rig.bones.length >= 64} onClick={() => {
                    if (!bone) return;
                    const index = rig.bones.length;
                    updateRig((old) => ({ ...old, bones: [...old.bones, { name: 'Bone ' + (index + 1), parent: boneIndex,
                      x: bone.x, y: Math.min(project.h, bone.y + project.h * 0.05) }] }));
                    setBoneId(index); setResult(undefined);
                  }}>Tambah tulang anak</button>
                </div>}
                {(pointTrack === 'joint' || pointTrack === 'target') && !!layer.chains.length && <div className="pair">
                  <label>Rantai
                    <select value={chainIndex} onChange={(event) => { setChainId(Number(event.target.value)); setJointId(track === 'target' ? 2 : 0); }}>
                      {layer.chains.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
                    </select>
                  </label>
                  {pointTrack === 'joint' && <label>Sendi
                    <select value={jointIndex} onChange={(event) => setJointId(Number(event.target.value))}>
                      {chain?.map((_, i) => <option key={i} value={i}>{layer.role === 'arm' ? ['Bahu', 'Siku', 'Pergelangan'][i] : i + 1}</option>)}
                    </select>
                  </label>}
                  {pointTrack === 'target' && <button type="button" disabled={!layer.targets?.[chainIndex]}
                    onClick={() => editLayer((item) => ({ ...item, targets: item.chains.map((_, i) => i === chainIndex ? null : item.targets?.[i] ?? null) }))}>Reset target</button>}
                </div>}
                {pointTrack === 'eye' && <label>Mata
                  <select value={eyeIndex} onChange={(event) => setEyeId(Number(event.target.value))}>
                    {rig.eyes.map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
                  </select>
                </label>}
                {advice && <details>
                  <summary>Asisten rig</summary>
                  <div className="motion-advice">
                    {advice.role && <p>{advice.role} · {rig.bones[advice.bind ?? -1]?.name ?? 'Tubuh otomatis'}
                      {matchesAdvice(layer, advice) ? ' · Aktif' : advice.uncertain ? ' · Perkiraan' : ' · Saran'}</p>}
                    <p>{advice.reason}</p>
                    {advice.role && !matchesAdvice(layer, advice) && <button type="button"
                      onClick={() => { if (advice.role) changeRole(advice.role, advice); }}>Terapkan saran rig</button>}
                    {(layer.role === 'body' || layer.role === 'cloth') && (
                      <div className="motion-zoom">
                        {(!rig.evidence.neck) && <button type="button" onClick={() => focusJoint(3)}>Koreksi leher</button>}
                        {(!rig.evidence.chest) && <button type="button" onClick={() => focusJoint(2)}>Koreksi dada</button>}
                        {(!rig.evidence.hips) && <button type="button" onClick={() => focusJoint(1)}>Koreksi pinggul</button>}
                      </div>
                    )}
                    {layer.role === 'arm' && (!rig.evidence.shoulders || !layer.contact) && <p>Bahu perkiraan.</p>}
                    {layer.role === 'arm' && chain && <button type="button" onClick={() => {
                      setPlacement({ id: layer.id, chain: chainIndex, points: [] });
                      setError('');
                      stage.current?.scrollIntoView({ block: 'center' });
                    }}>Pasang ulang lengan</button>}
                  </div>
                </details>}
                {position && <div className="pair">
                  <label>Posisi X · {Math.round(position.x)}
                    <input type="range" min="0" max={project.w} value={position.x}
                      onPointerDown={() => { rangeGesture.current = 'x'; }} onPointerUp={endRangeGesture}
                      onPointerCancel={endRangeGesture} onBlur={endRangeGesture}
                      onChange={(event) => putPoint({ x: Number(event.target.value), y: position.y })} />
                  </label>
                  <label>Posisi Y · {Math.round(position.y)}
                    <input type="range" min="0" max={project.h} value={position.y}
                      onPointerDown={() => { rangeGesture.current = 'y'; }} onPointerUp={endRangeGesture}
                      onPointerCancel={endRangeGesture} onBlur={endRangeGesture}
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
                    if (value !== 'webm' && value !== 'mp4' && value !== 'png' && value !== 'compatible') return;
                    setFormat(value); setResult(undefined);
                    if ((value === 'mp4' || value === 'compatible') && exportBg === 'clear') setExportBg('solid');
                  }}>
                    {Object.entries(media).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
                  </select>
                </label>
                <label>Latar ekspor
                  <select value={exportBg} onChange={(event) => { setExportBg(event.target.value); setResult(undefined); }}>
                    <option value="clear" disabled={format === 'mp4' || format === 'compatible'}>Transparan</option>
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
                    <option value={4096}>Ukuran asli</option><option value={2048}>Maks. 2048 px</option>
                    <option value={1080}>Maks. 1080 px</option>
                  </select>
                </label>
              </div>
            </details>
            <button type="button" className="primary" onClick={() => void exportVideo()}>Buat ekspor</button>
          </fieldset>
        </>
      )}
      {busy && <div>
        <progress value={progress} aria-label={progress === undefined ? 'Membaca file' : format === 'compatible' ? 'Merekam video' : 'Mengekspor frame'} />
        <button type="button" onClick={() => job.current?.abort()}>Batalkan</button>
      </div>}
      {result && <button type="button" onClick={() => save(result.blob, result.name)}>Unduh {result.name}</button>}
      {error && <p role="alert">{error}</p>}
    </Studio>
  );
}
