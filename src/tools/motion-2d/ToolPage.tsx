import { LunarColor } from '../../components/LunarColor';
import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { checkTool } from '../../public/catalog';
import { save } from '../shared/Local';
import { createPortal } from 'react-dom';
import {
  Activity, ArrowDown, ArrowLeftRight, ArrowUp, Bone, Cloud, Crosshair, Eye, EyeOff, Gem, Grid2X2, Hand, ImagePlus,
  Leaf, Maximize, Minus, Move, Palette, Pause, Play, Plus, Redo2, RotateCcw, Shirt, SlidersHorizontal, Smile, UserRound, Waves,
  Square, Upload, Undo2, Wind,
} from 'lucide-react';
import WorkspacePanel, { type Panel } from './WorkspacePanel';
import { loadProject, MotionRenderer, roles } from './engine.ts';
import { autoRig, clamp } from './rig.ts';
import { fabricDefaults, garment } from './cloth.ts';
import { defaults } from './physics.ts';
import { pngSequence } from './png-sequence.ts';
import { exportFixed } from './video.ts';
import { isMove, partFor, parts, type Options } from './simple.ts';
import type { Binding, Moves, Point, Project, Rig, Role } from './types.ts';
import { MAX_RIG_BYTES, readRig } from './rig-file.ts';
import { emptyHistory, rigHistory } from './rig-history.ts';
import { matchesAdvice, recommend } from './assistant.ts';
import { PreviewBudget, PreviewRun, previewScale } from './preview-budget';
import MotionStage, { fittedView, focusView, zoomView, type StagePoint } from './MotionStage';
import LayerPicker, { Thumbnail, labels as roleLabels } from './LayerPicker';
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
  ['wind', 'Intensitas angin', 0, 3], ['propagation', 'Jeda pangkal ke ujung', 0, 2], ['direction', 'Arah angin', -180, 180],
  ['turbulence', 'Turbulensi', 0, 1], ['stiffness', 'Kekakuan rambut', 0, 1],
  ['flexibility', 'Kelenturan rambut', 0, 1], ['damping', 'Redaman rambut', 0, 1],
  ['inertia', 'Inersia rambut', 0, 2], ['wave', 'Gelombang rambut', 0, 2],
  ['frequency', 'Gelombang / loop', 1, 6], ['gravity', 'Gravitasi rambut', 0, 2],
  ['arms', 'Ayunan lengan', 0, 2], ['cloth', 'Gerak kain', 0, 2], ['accessories', 'Gerak aksesori', 0, 2],
  ['intensity', 'Intensitas ekspresi', 0, 2], ['interval', 'Interval kedip', 2, 8], ['blinkSpeed', 'Kecepatan kedip', 0.25, 2],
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

type Track = StagePoint['track'];
type Format = 'webm' | 'mp4' | 'png' | 'compatible';
const media = { webm: 'WebM · VP8', mp4: 'MP4 · AVC', png: 'PNG · ZIP', compatible: 'Kompatibel' };
const extensions = { webm: 'webm', mp4: 'mp4', png: 'zip' };
const presetButtons = [['idle', 'Santai', Activity], ['wind', 'Angin', Wind],
  ['strong', 'Kuat', Cloud], ['calm', 'Tenang', Leaf]] as const;
const modes = [['auto', 'Otomatis', Activity], ['part', 'Per bagian', Hand], ['manual', 'Manual', SlidersHorizontal]] as const;
type Mode = typeof modes[number][0];
const partOrder: (keyof Moves)[] = ['hair', 'head', 'eye', 'mouth', 'arm', 'body', 'cloth', 'accessory'];
const partIcons = { hair: Waves, head: UserRound, eye: Eye, mouth: Smile, arm: Hand, body: Move, cloth: Shirt, accessory: Gem };
const controls = [
  ['wind', 'frequency'],
  ['direction', 'turbulence', 'stiffness', 'flexibility', 'damping', 'inertia', 'wave', 'propagation', 'gravity'],
  ['cloth', 'arms', 'accessories', 'motion', 'breath', 'head', 'turn', 'pitch'],
  ['intensity', 'blinkSpeed', 'interval', 'gazeX', 'gazeY'],
] as const;
type MotionParameter = typeof parameters[number][0];
function elapsed(phase: number, seconds: number) {
  const total = Math.floor(phase * seconds);
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}
function paintRange(value: number, min: number, max: number): CSSProperties & {'--motion-progress': string} {
  return { '--motion-progress': ((value - min) / (max - min) * 100) + '%' };
}
const armJoints = ['bahu', 'siku', 'pergelangan'];

function moveRigPoint(rig: Rig, track: Track, layerId: number, boneId: number, eyeId: number,
  chainId: number, jointId: number, point: Point, project: Project): Rig {
  if (track === 'bone') return { ...rig, bones: rig.bones.map((bone, i) => i === boneId ? { ...bone, ...point } : bone) };
  if (track === 'eye') return { ...rig, eyes: rig.eyes.map((eye, i) => i === eyeId ? {
    ...eye, dx: Math.max(-4096, Math.min(4096, eye.dx + point.x - eye.x)),
    dy: Math.max(-4096, Math.min(4096, eye.dy + point.y - eye.y)), ...point,
  } : eye) };
  return { ...rig, layers: rig.layers.map((binding) => {
    if (binding.id !== layerId) return binding;
    if (track === 'pivot') return { ...binding, pivot: point };
    if (track === 'cloth') {
      const item = project.layers[layerId], bounds = garment(item);
      const fabric = binding.fabric ?? fabricDefaults(item.name);
      const pin = Math.round(clamp((point.y - bounds.y) / Math.max(1, bounds.h), 0.05, 0.9) * 100) / 100;
      return { ...binding, fabric: { ...fabric, pin } };
    }
    if (track === 'joint') return { ...binding, chains: binding.chains.map((path, i) =>
      i === chainId ? path.map((joint, j) => j === jointId ? point : joint) : path) };
    return { ...binding, targets: binding.chains.map((_, i) => i === chainId ? point : binding.targets?.[i] ?? null) };
  }) };
}

function canParent(rig: Rig, child: number, parent: number) {
  for (let index = parent; index >= 0; index = rig.bones[index].parent) {
    if (index === child) return false;
  }
  return true;
}

type PreviewReport = NonNullable<ReturnType<PreviewRun['record']>> & ReturnType<MotionRenderer['diagnostics']> & {
  viewport: [number, number];
  dpr: number;
  source: [number, number];
  layers: number;
  settings: Partial<Options>;
};
const eyeRanges = [
  ['dx', 'Geser mata X', -4096, 4096, 0.25], ['dy', 'Geser mata Y', -4096, 4096, 0.25],
  ['w', 'Lebar mata', 1, 4096, 0.5], ['h', 'Tinggi mata', 1, 4096, 0.5],
  ['top', 'Kelopak atas', -2, -0.05, 0.01], ['bottom', 'Kelopak bawah', 0.05, 2, 0.01],
  ['tilt', 'Kemiringan', -1, 1, 0.01], ['limitX', 'Batas iris X', 0, 0.5, 0.01], ['limitY', 'Batas iris Y', 0, 0.5, 0.01],
] as const;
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
  const [mode, setMode] = useState<Mode>('auto');
  const manual = mode === 'manual';
  const [panel, setPanel] = useState<Panel>('motion');
  const editing = manual && panel === 'rig';
  const [reveal, setReveal] = useState(0);
  const [layerHits, setLayerHits] = useState<number[]>([]);
  const [activePart, setActivePart] = useState<keyof Moves>();
  const [allParts, setAllParts] = useState(false);
  const [previewTransparent, setPreviewTransparent] = useState(true);
  const [guides, setGuides] = useState({ bone: true, mesh: false, pivot: true, box: false });
  const [header, setHeader] = useState<HTMLElement | null>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const studio = useRef<HTMLElement>(null);
  const backgroundDialog = useRef<HTMLDialogElement>(null);
  const timeline = useRef<HTMLInputElement>(null);
  const timeDisplay = useRef<HTMLSpanElement>(null);
  const [track, setTrack] = useState<Track>('pivot');
  const [boneId, setBoneId] = useState(4);
  const [chainId, setChainId] = useState(0);
  const [jointId, setJointId] = useState(2);
  const [eyeId, setEyeId] = useState(0);
  const [format, setFormat] = useState<Format>('webm');
  const [fps, setFps] = useState(30);
  const [exportBg, setExportBg] = useState('clear');
  const [color, setColor] = useState('#ffffff');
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
    (track === 'joint' && !chain) || (track === 'eye' && !eye) ||
    (track === 'cloth' && layer?.role !== 'cloth') ? 'pivot' : track;
  const garmentBounds = pointTrack === 'cloth' && project && layer ? garment(project.layers[layer.id]) : undefined;
  const fabricPin = pointTrack === 'cloth' && project && layer
    ? (layer.fabric ?? fabricDefaults(project.layers[layer.id].name)).pin : 0;
  const visibleParts = useMemo(() => new Set(rig?.layers.flatMap((binding) => {
    const key = partFor(binding, rig);
    return key ? [key] : [];
  })), [rig]);
  const partsAvailable = partOrder.filter((key) => visibleParts.has(key));
  const currentPart = activePart && visibleParts.has(activePart) ? activePart : partsAvailable[0];
  const position = garmentBounds ? { x: garmentBounds.x + garmentBounds.w / 2, y: garmentBounds.y + garmentBounds.h * fabricPin } :
    pointTrack === 'pivot' ? layer?.pivot : pointTrack === 'bone' ? bone : pointTrack === 'eye' ? eye :
    pointTrack === 'joint' ? chain?.[jointIndex] : layer?.targets?.[chainIndex] ?? chain?.[2];
  const posePoint = draftPoint ?? position;
  const liveRig = useMemo(() => rig && project && draftPoint
    ? moveRigPoint(rig, pointTrack, selected, boneIndex, eyeIndex, chainIndex, jointIndex, draftPoint, project)
    : rig, [rig, project, draftPoint, pointTrack, selected, boneIndex, eyeIndex, chainIndex, jointIndex]);
  const rest = editing && (!!placement || !!options.rest);
  const playback = useRef({ options, playing, rig: liveRig, editing, rest });
  useLayoutEffect(() => {
    playback.current = { options, playing, rig: liveRig, editing, rest };
  }, [options, playing, liveRig, editing, rest]);
  useLayoutEffect(() => {
    setHeader(studio.current?.closest('.route-workspace')?.querySelector<HTMLElement>('.route-header') ?? null);
  }, []);

  function revealPanel(next: Panel) {
    setPanel(next);
    setReveal((value) => value + 1);
  }

  function chooseMode(next: Mode) {
    setPlacement(undefined);
    setDraftPoint(undefined);
    setMode(next);
    if (next === 'auto') revealPanel('motion');
    else revealPanel('rig');
  }

  function openPanel(next: Panel) {
    if (next === 'rig' && mode === 'auto') {
      chooseMode('part');
      return;
    }
    if (next !== 'rig') {
      setPlacement(undefined);
      setDraftPoint(undefined);
    }
    setPanel(next);
  }

  function showLayer(id: number, fromLayers = false) {
    chooseLayer(id);
    const item = rig?.layers.find((binding) => binding.id === id);
    const chosen = item && rig && partFor(item, rig);
    const toManual = fromLayers && (mode !== 'part' || !chosen);
    if ((manual || toManual) && rig && project && item?.role === 'eye') {
      const eye = rig.eyes[0];
      if (eye) {
        setEyeId(0);
        setTrack('eye');
        setView(focusView(eye, project, Math.max(2, view.scale)));
      }
    }
    if (mode === 'part' && chosen) setActivePart(chosen);
    if (toManual) chooseMode('manual');
    else if (manual || mode === 'part') revealPanel('rig');
  }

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
    setMode('auto');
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
      let lastRest = false;
      let nextFrame = 0;
      let resizePending = true;
      let ready = false;
      const budget = new PreviewBudget();
      const mobile = matchMedia('(max-width: 768px), (pointer: coarse)');
      const fit = element.parentElement ?? wrapper;
      let fitWidth = fit.clientWidth;
      const resize = () => {
        const { playing, editing } = playback.current;
        const displayScale = fitWidth / source.w;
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
      const observer = new ResizeObserver(([entry]) => { fitWidth = entry.contentRect.width; resize(); });
      resize();
      observer.observe(fit);
      const resetBudget = () => {
        budget.reset();
        nextFrame = 0;
        if (document.hidden) stopMeasurement();
      };
      document.addEventListener('visibilitychange', resetBudget);
      function render(time: number) {
        const { playing: moving, options: values, rig: activeRig, editing, rest } = playback.current;
        const measurement = running.current;
        const hidden = document.hidden;
        if (measurement && (!moving || editing || job.current || hidden ||
            measurement.options !== values || measurement.rig !== activeRig)) stopMeasurement();
        const sample = running.current;
        const start = sample ? performance.now() : 0;
        const useBudget = moving && !editing && !hidden && (mobile.matches || Math.max(source.w, source.h) > 2048);
        if (!useBudget) budget.reset();
        resize();
        if (moving) {
          const seconds = values.duration ?? 5;
          nowPhase.current = (nowPhase.current + Math.min(100, time - prev) / (seconds * 1000)) % 1;
          if (timeline.current) {
            timeline.current.valueAsNumber = nowPhase.current;
            timeline.current.style.setProperty('--motion-progress', (nowPhase.current * 100) + '%');
          }
          const text = elapsed(nowPhase.current, seconds);
          if (timeDisplay.current && timeDisplay.current.textContent !== text) timeDisplay.current.textContent = text;
        }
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
        const dirty = resizePending || lastOptions !== values || rigChanged || lastRest !== rest;
        if (ready && (dirty || (lastPhase !== nowPhase.current && (!moving || time >= nextFrame - 1)))) {
          const step = 1000 / 60;
          nextFrame = dirty || time - nextFrame >= step ? time + step : nextFrame + step;
          instance.render(nowPhase.current, { ...values, rest, transparent: true });
          lastRest = rest;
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
      setLayerHits([]);
      setActivePart(undefined);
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

  function editLayer(edit: (binding: Binding) => Binding, group?: string) {
    updateRig((previous) => ({ ...previous,
      layers: previous.layers.map((item) => item.id === selected ? edit(item) : item) }), group);
  }

  function editRange(key: string) {
    return {
      onPointerDown: () => { rangeGesture.current = key; },
      onPointerUp: endRangeGesture, onPointerCancel: endRangeGesture, onBlur: endRangeGesture,
    };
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

  function selectStagePoint(target: StagePoint) {
    setTrack(target.track);
    if (target.track === 'bone') setBoneId(target.index);
    if (target.track === 'eye') setEyeId(target.index);
    if (target.track === 'joint' || target.track === 'target') setChainId(target.chain);
    if (target.track === 'joint') setJointId(target.joint);
  }

  function putPoint(point: Point) {
    if (!project || !position || (pointTrack !== 'target' && point.x === position.x && point.y === position.y)) return;
    updateRig((old) => moveRigPoint(old, pointTrack, selected, boneIndex, eyeIndex, chainIndex, jointIndex, point, project),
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

  function moveLayer(id: number, direction: number) {
    updateRig((old) => {
      const layers = [...old.layers];
      const index = layers.findIndex((item) => item.id === id);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= layers.length) return old;
      [layers[next], layers[index]] = [layers[index], layers[next]];
      return { ...old, layers };
    });
  }

  function changeRole(id: number, role: Role, advice?: ReturnType<typeof recommend>) {
    const layer = rig?.layers.find((item) => item.id === id);
    if (!project || !rig || !layer) return;
    setPlacement(undefined);
    const overrides = project.layers.map((l) => l.id === id ? role : rig.layers.find((c) => c.id === l.id)?.role);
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
        if (item.id !== id) return item;
        const binding = auto ? { ...auto.layers[id], visible: item.visible } : item;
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

  const originalLayer = baseRig.current?.layers.find((item) => item.id === selected);
  const advice = useMemo(() => project && rig && manual && originalLayer
    ? recommend(project.layers[selected], originalLayer, rig) : undefined, [project, rig, manual, originalLayer, selected]);

  function focusJoint(index: number) {
    if (!rig || !project) return;
    const joint = rig.bones[index];
    const spacing = Math.min(...rig.bones.slice(0, 5).filter((bone) => bone !== joint)
      .map((bone) => Math.hypot(joint.x - bone.x, joint.y - bone.y)));
    const fit = (canvas.current?.parentElement?.clientWidth || project.w) / project.w;
    setMode('manual');
    revealPanel('rig');
    setTrack('bone');
    setBoneId(index);
    setView(focusView(joint, project, clamp(52 / (fit * Math.max(1, spacing)), 1.5, 12)));
  }

  function pickStage(point: Point) {
    if (!placement || !project) {
      const hits = renderer.current?.pick(point.x, point.y) ?? [];
      setLayerHits([...hits]);
      if (hits[0] !== undefined) showLayer(hits[0]);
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
      ...item, chains: placement.chain === item.chains.length ? [...item.chains, points]
        : item.chains.map((path, i) => i === placement.chain ? points : path),
      targets: item.targets && (placement.chain === item.chains.length ? [...item.targets, null]
        : item.targets.map((target, i) => i === placement.chain ? null : target)),
      pinnedShoulders: item.pinnedShoulders && (placement.chain === item.chains.length
        ? [...item.pinnedShoulders, false] : item.pinnedShoulders),
    } : item) }));
    setPlacement(undefined);
    setChainId(placement.chain);
    setTrack('joint');
    setJointId(2);
  }

  function placeArm(index = chainIndex) {
    if (layer?.role !== 'arm' || index < 0 || index > layer.chains.length || index >= 2) return;
    setPlaying(false);
    nowPhase.current = 0;
    setPhase(0);
    setPlacement({ id: layer.id, chain: index, points: [] });
    setView(fittedView);
    setError('');
  }

  function seek(value: number) {
    setPlaying(false);
    nowPhase.current = value;
    setPhase(value);
  }

  function applyPreset(value: string) {
    if (!isPreset(value)) return;
    setPreset(value);
    setOptions((old) => ({ ...old, ...presetBase, ...presets[value], duration: old.duration ?? 5 }));
    setResult(undefined);
  }

  function sliders(keys: readonly MotionParameter[]) {
    return keys.map((key) => {
      const setting = parameters.find(([name]) => name === key);
      if (!setting) return null;
      const [, label, min, max] = setting;
      const value = options[key] ?? presetBase[key];
      return <label className="motion-range" key={key}><span>{label}</span>
        <input type="range" aria-label={label} min={min} max={max} style={paintRange(value, min, max)}
          step={key === 'direction' || key === 'frequency' ? 1 : 0.05}
          value={value} onChange={(event) => changeOptions({ [key]: Number(event.target.value) })} />
        <span className="motion-range-value">{value}</span>
      </label>;
    });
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

  const upload = <span className="tool-file">
    <input type="file" name="assets" aria-label={project ? 'Ganti file' : 'ZIP layer atau PNG transparan'} multiple
      accept=".zip,.png,application/zip,image/png" disabled={busy}
      onChange={(event) => { void importFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
    {project ? <><ArrowLeftRight size={17} aria-hidden="true" /><span aria-hidden="true">Ganti file</span></>
      : <><Plus size={17} aria-hidden="true" /><span aria-hidden="true">Pilih file</span></>}
  </span>;
  const headerActions = <div className="motion-header-actions">
    {project && <span className="motion-replace">{upload}</span>}
    <button type="button" className="primary" aria-label="Buat ekspor" disabled={busy || !project}
      onClick={() => void exportVideo()}>Ekspor <Upload size={17} aria-hidden="true" /></button>
  </div>;
  const activeBox = manual && layer && project ? project.layers[layer.id].box : undefined;

  const historyButtons = <>                <button type="button" aria-label="Urungkan" disabled={!history.past.length} onClick={() => {
                  setPlacement(undefined); dispatch({ type: 'undo' }); setResult(undefined);
                }}><Undo2 size={19} aria-hidden="true" /></button>
                <button type="button" aria-label="Ulangi" disabled={!history.future.length} onClick={() => {
                  setPlacement(undefined); dispatch({ type: 'redo' }); setResult(undefined);
                }}><Redo2 size={19} aria-hidden="true" /></button>
  </>;
  const rigFiles = rig ? (            <details>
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
            </details>) : null;

  return <section className="motion-studio" ref={studio} aria-label="Motion 2D">
    {header ? createPortal(headerActions, header) : headerActions}
    <div className="motion-workspace" ref={workspace}>
      <div className="motion-work">
        <div className="motion-modes" role="group" aria-label="Mode animasi">
          {modes.map(([id, label, Icon]) => <button key={id} type="button" aria-pressed={mode === id} disabled={busy}
            onClick={() => chooseMode(id)}><Icon size={16} aria-hidden="true" />{label}</button>)}
        </div>
        <div className="motion-viewport" data-transparent={previewTransparent}
          style={previewTransparent ? undefined : { backgroundColor: color }}>
          {project && rig ? <>
            <MotionStage key={rig.source} project={project} stage={stage} canvas={canvas}
              view={view} setView={setView}
              guideData={editing && layer ? { rig: liveRig ?? rig, binding: liveRig?.layers.find(item => item.id === selected) ?? layer,
                box: activeBox, guides } : undefined}
              handle={editing && !placement ? posePoint : undefined}
              markers={placement?.points} disabled={busy} onSelectPoint={selectStagePoint} onPreview={setDraftPoint} onCommit={putPoint} onPick={pickStage} />
            <div className="motion-zoom" role="group" aria-label="Zoom pratinjau">
              <button type="button" disabled={busy} onClick={() => setView(zoomView(view, 1.25))}
                aria-label="Perbesar pratinjau"><Plus size={19} aria-hidden="true" /></button>
              <button type="button" disabled={busy} onClick={() => setView(zoomView(view, 0.8))}
                aria-label="Perkecil pratinjau"><Minus size={19} aria-hidden="true" /></button>
              <button type="button" className="motion-fit" disabled={busy} onClick={() => setView(fittedView)} aria-label="Paskan pratinjau">
                <Maximize size={16} aria-hidden="true" />{Math.round(view.scale * 100)}%
              </button>
            </div>
            <span className="motion-dimensions">{project.w} × {project.h} px · {project.layers.length} layer</span>
          </> : <div className="motion-empty">
            <ImagePlus size={64} strokeWidth={1.2} aria-hidden="true" />
            <h2>Impor karakter</h2>
            <p>ZIP layer atau PNG transparan</p>
            {upload}
          </div>}
          <div className="motion-feedback">
            {busy && <div className="motion-job">
              <progress value={progress} aria-label={progress === undefined ? 'Membaca file' : format === 'compatible' ? 'Merekam video' : 'Mengekspor frame'} />
              <button type="button" onClick={() => job.current?.abort()}>Batalkan</button>
            </div>}
            {placement && <div className="motion-job">
              <p role="status">Ketuk {armJoints[placement.points.length]} · {placement.points.length + 1}/3</p>
              <button type="button" onClick={() => { setPlacement(undefined); setError(''); }}>Batal penempatan</button>
            </div>}
            {result && <button type="button" className="primary" onClick={() => save(result.blob, result.name)}>Unduh {result.name}</button>}
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
        <div className="motion-playback" role="group" aria-label="Kontrol putar">
          <button type="button" disabled={busy || !project} aria-label={playing && project ? 'Jeda' : 'Putar'} onClick={() => {
            if (playing) setPhase(nowPhase.current);
            if (!playing && options.rest) setOptions((previous) => ({ ...previous, rest: false }));
            setPlaying(!playing);
          }}>{playing && project ? <Pause aria-hidden="true" size={19} /> : <Play aria-hidden="true" size={19} />}
            <span aria-hidden="true">{playing && project ? 'Jeda' : 'Putar'}</span>
          </button>
          <span className="motion-time" ref={timeDisplay}>{elapsed(phase, options.duration ?? 5)}</span>
          <input ref={timeline} aria-label="Posisi putar" type="range" min="0" max="1" step="0.001" value={phase}
            style={paintRange(phase, 0, 1)} disabled={busy || !project}
            onChange={(event) => seek(Number(event.target.value))} />
          <button type="button" disabled={busy || !project} aria-label="Ke awal" onClick={() => seek(0)}>
            <RotateCcw size={18} aria-hidden="true" /><span aria-hidden="true">Ke awal</span>
          </button>
          <button type="button" aria-haspopup="dialog" onClick={() => backgroundDialog.current?.showModal()}>
            <Palette size={18} aria-hidden="true" />Latar
          </button>
        </div>
        <dialog className="motion-background" ref={backgroundDialog} aria-labelledby="motion-bg-title">
          <h2 id="motion-bg-title">Latar kanvas</h2>
          <button type="button" aria-pressed={previewTransparent} onClick={() => setPreviewTransparent(!previewTransparent)}>
            <Grid2X2 size={17} aria-hidden="true" />Pratinjau transparan
          </button>
          <label>Warna latar video<LunarColor value={color} disabled={busy} onValueChange={selectedColor => {
            setColor(selectedColor); setPreviewTransparent(false); setResult(undefined);
          }} /></label>
          <form method="dialog"><button type="submit" className="primary">Tutup</button></form>
        </dialog>
      </div>
      <WorkspacePanel workspace={workspace} active={panel} onSelect={openPanel} reveal={reveal}>
        <section className="motion-panel-content" key={panel} aria-label={panel === 'motion' ? 'Pola gerak' : panel === 'layers' ? 'Susunan layer' : panel === 'rig' ? 'Kontrol rig' : 'Pengaturan ekspor'}>
          {panel === 'motion' && <fieldset disabled={busy} className="motion-fields">
            <div className="motion-heading"><h2>Pola gerak</h2>{preset === 'custom' && <span>Kustom</span>}</div>
            {rig?.simple && Object.keys(rig.simple).length > 0 && <button type="button" onClick={() => chooseMode('part')}>Gerak per bagian aktif</button>}
            <div className="motion-presets">
              {presetButtons.map(([id, label, Icon]) => <button type="button" key={id} aria-pressed={preset === id}
                onClick={() => applyPreset(id)}><Icon size={22} aria-hidden="true" />{label}</button>)}
            </div>
            {sliders(controls[0])}
            <details open><summary>Angin &amp; rambut</summary><div className="motion-fields">
              {sliders(controls[1])}
              <label className="motion-check"><input type="checkbox" checked={!!options.collision}
                onChange={(event) => changeOptions({ collision: event.target.checked })} />Batasi rambut di tepi wajah</label>
            </div></details>
            <details open><summary>Tubuh, kain &amp; aksesori</summary><div className="motion-fields">{sliders(controls[2])}</div></details>
            <details open><summary>Wajah &amp; mata</summary><div className="motion-fields">
              <label>Ekspresi<LunarSelect value={options.expression ?? 'neutral'}
                onValueChange={selectedValue => changeOptions({ expression: selectedValue })}>
                <LunarOption value="neutral">Netral</LunarOption><LunarOption value="happy">Gembira</LunarOption>
                <LunarOption value="surprised">Terkejut</LunarOption><LunarOption value="sleepy">Mengantuk</LunarOption>
              </LunarSelect></label>
              {sliders(controls[3])}
              <label className="motion-check"><input type="checkbox" checked={options.blink ?? true}
                onChange={(event) => changeOptions({ blink: event.target.checked })} />Kedip mata</label>
              <label className="motion-check"><input type="checkbox" checked={!!options.mouth}
                onChange={(event) => changeOptions({ mouth: event.target.checked })} />Gerak mulut</label>
              <label className="motion-check"><input type="checkbox" checked={!!options.tracking}
                onChange={(event) => changeOptions({ tracking: event.target.checked })} />Pandangan sinkron</label>
            </div></details>
          </fieldset>}
          {panel === 'layers' && <div className="motion-fields">
            <h2>Susunan layer</h2>
            {!project || !rig ? <p>Impor karakter untuk melihat layer.</p> : <>
              <ol className="motion-layers">
                {rig.layers.map((item, index) => {
                  const asset = project.layers[item.id];
                  return <li key={item.id}>
                    <button type="button" disabled={busy} aria-pressed={item.visible}
                      aria-label={`Tampilkan layer ${asset.name}`}
                      onClick={() => updateRig((old) => ({ ...old, layers: old.layers.map((binding) =>
                        binding.id === item.id ? { ...binding, visible: !binding.visible } : binding) }))}>
                      {item.visible ? <Eye size={17} aria-hidden="true" /> : <EyeOff size={17} aria-hidden="true" />}
                    </button>
                    <button type="button" className="motion-layer-name" disabled={busy}
                      aria-current={selected === item.id ? 'true' : undefined}
                      onClick={() => showLayer(item.id, true)}><Thumbnail layer={asset} /><span>{asset.name}</span></button>
                    <button type="button" disabled={busy || index === 0} aria-label={'Ke belakang ' + asset.name}
                      onClick={() => moveLayer(item.id, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
                    <button type="button" disabled={busy || index === rig.layers.length - 1} aria-label={'Ke depan ' + asset.name}
                      onClick={() => moveLayer(item.id, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
                    <LunarSelect disabled={busy} aria-label={'Jenis ' + asset.name} value={item.role}
                      onValueChange={selectedValue => {
                        const role = selectedValue;
                        if (isRole(role) && role !== item.role) changeRole(item.id, role);
                      }}>
                      {roles.map((role) => <LunarOption key={role} value={role}>{roleLabels[role]}</LunarOption>)}
                    </LunarSelect>
                  </li>;
                })}
              </ol>
            </>}
          </div>}
          {panel === 'rig' && (!project || !rig ? <p>Impor karakter untuk mengatur rig.</p> :
            mode === 'part' ? <fieldset disabled={busy} className="motion-fields">
              <div className="motion-heading"><h2>Gerak per bagian</h2>
                <div className="motion-row">
                  {partsAvailable.length > 4 && <button type="button" aria-expanded={allParts}
                    onClick={() => setAllParts(!allParts)}>Semua</button>}
                  {historyButtons}
                </div>
              </div>
              {currentPart ? <>
                <div className="motion-parts" data-expanded={allParts} role="group" aria-label="Bagian karakter">
                  {partsAvailable.map((key) => {
                    const Icon = partIcons[key];
                    return <button type="button" key={key} aria-pressed={currentPart === key}
                      title={rig.simple?.[key] ? 'Gerak tersimpan' : undefined} onClick={() => setActivePart(key)}>
                      <Icon size={17} aria-hidden="true" />{parts[key].name}
                      {rig.simple?.[key] && <span aria-hidden="true">✓</span>}
                    </button>;
                  })}
                </div>
                <div className="motion-parts" data-expanded="true" role="group" aria-label="Jenis gerakan">
                  {Object.entries(parts[currentPart].moves).map(([key, [name]]) => <button type="button" key={key}
                    aria-pressed={rig.simple?.[currentPart] === key} onClick={() => chooseMove(currentPart,
                      rig.simple?.[currentPart] === key ? '' : key)}>{name}</button>)}
                </div>
                {currentPart === 'arm' && <button type="button" onClick={() => {
                  const arm = rig.layers.find((item) => item.id === selected && item.role === 'arm') ??
                    rig.layers.find((item) => item.role === 'arm' && item.visible);
                  if (arm) chooseLayer(arm.id);
                  chooseMode('manual');
                }}><Bone size={17} aria-hidden="true" />Atur titik &amp; kunci bahu</button>}
                {rig.simple && Object.keys(rig.simple).length > 0 && <button type="button"
                  onClick={() => updateRig((old) => ({ ...old, simple: {} }))}>Hapus gerak per bagian</button>}
              </> : <p>Layer yang terlihat belum memiliki bagian gerak.</p>}
              {rigFiles}
            </fieldset> : <fieldset disabled={busy} className="motion-fields">
              <div className="motion-rig-tools">
                <LayerPicker project={project} rig={rig} selected={selected}
                  onChoose={(id) => { showLayer(id); if (!manual) setMode('manual'); }} />
                {historyButtons}
              </div>
              {layer && manual && <>
                {layerHits.length > 1 && <div className="motion-parts" role="group" aria-label="Layer bertumpuk">
                  {layerHits.map((id) => <button type="button" key={id} aria-pressed={id === selected}
                    onClick={() => showLayer(id)}>{project.layers[id].name}</button>)}
                </div>}
                {layer.role === 'arm' && chain && <div className="motion-row">
                  {layer.chains.map((path, index) => <button key={index} type="button" aria-pressed={!!layer.targets?.[index]}
                    onClick={() => {
                      const active = !!layer.targets?.[index];
                      editLayer((item) => ({ ...item, targets: item.chains.map((_, i) =>
                        i === index ? active ? null : { ...path[2] } : item.targets?.[i] ?? null) }));
                      setChainId(index);
                      setTrack(active ? 'joint' : 'target');
                      setGuides((previous) => ({ ...previous, bone: true }));
                    }}><Crosshair size={17} aria-hidden="true" />IK lengan {index + 1}</button>)}
                  <button type="button" aria-pressed={!!layer.pinnedShoulders?.[chainIndex]} onClick={() =>
                    editLayer((item) => ({ ...item, pinnedShoulders: item.chains.map((_, i) =>
                      i === chainIndex ? !item.pinnedShoulders?.[i] : !!item.pinnedShoulders?.[i]) }))}>Kunci bahu</button>
                  <button type="button" onClick={() => placeArm()}>Pasang ulang lengan</button>
                  <button type="button" disabled={layer.chains.length > 1} onClick={() => placeArm(1)}>Tambah lengan</button>
                  {layer.chains.length === 2 && <button type="button" onClick={() => {
                    editLayer((item) => ({ ...item, chains: item.chains.filter((_, i) => i !== chainIndex),
                      targets: item.targets?.filter((_, i) => i !== chainIndex),
                      pinnedShoulders: item.pinnedShoulders?.filter((_, i) => i !== chainIndex) }));
                    setChainId(0);
                  }}>Hapus lengan</button>}
                </div>}
                <div className="motion-row" role="group" aria-label="Panduan rig">
                  {([['bone', 'Bone', Bone], ['mesh', 'Mesh', Grid2X2], ['pivot', 'Pivot', Move], ['box', 'Batas', Square]] as const)
                    .map(([key, label, Icon]) => <button type="button" key={key} aria-pressed={guides[key]}
                      onClick={() => setGuides((old) => ({ ...old, [key]: !old[key] }))}><Icon size={15} aria-hidden="true" />{label}</button>)}
                  <button type="button" aria-pressed={!!options.rest} onClick={() => {
                    setOptions((previous) => ({ ...previous, rest: !previous.rest }));
                    if (!options.rest) seek(0);
                  }}>Pose dasar</button>
                </div>
                <div className="motion-fields">
                  <label>Tipe layer
                    <LunarSelect value={layer.role} onValueChange={selectedValue => {
                      const role = selectedValue;
                      if (!isRole(role)) return;
                      if (role !== layer.role) changeRole(selected, role);
                    }}>
                      {roles.map((role) => <LunarOption key={role}>{role}</LunarOption>)}
                    </LunarSelect>
                  </label>
                  <label>Ikatan tulang
                    <LunarSelect value={layer.bind} onValueChange={selectedValue => {
                      const bind = Number(selectedValue); editLayer((item) => ({ ...item, bind }));
                    }}>
                      <LunarOption value="-1">Bobot tubuh</LunarOption>
                      {rig.bones.map((b, i) => <LunarOption key={i} value={i}>{b.name}</LunarOption>)}
                    </LunarSelect>
                  </label>
                  <label>Pengaruh mesh
                    <input type="range" min="0" max="1" step="0.01" value={layer.influence} {...editRange('influence')}
                      onChange={(event) => {
                        const influence = event.target.valueAsNumber;
                        editLayer((item) => ({ ...item, influence }), rangeGesture.current);
                      }} />
                  </label>
                  {layer.role === 'arm' && <label className="motion-check">
                    <input type="checkbox" checked={!!layer.followFace} onChange={(event) => {
                      const followFace = event.target.checked;
                      editLayer((item) => ({ ...item, followFace }));
                    }} />Tangan mengikuti wajah
                  </label>}
                  {layer.role === 'cloth' && (['pin', 'sway'] as const).map((key) => {
                    const fallback = fabricDefaults(project.layers[layer.id].name);
                    return <label key={key}>{key === 'pin' ? 'Batas kain' : 'Ayunan kain'}
                      <input type="range" min={key === 'pin' ? 0.05 : 0} max={key === 'pin' ? 0.9 : 2}
                        step="0.01" value={(layer.fabric ?? fallback)[key]} {...editRange(key)}
                        onChange={(event) => {
                          const value = event.target.valueAsNumber;
                          editLayer((item) => ({ ...item, fabric: { ...(item.fabric ?? fallback), [key]: value } }), rangeGesture.current);
                        }} />
                    </label>;
                  })}
                  <label>Titik rig
                    <LunarSelect value={pointTrack} onValueChange={selectedValue => {
                      const value = selectedValue;
                      if (value === 'pivot' || value === 'bone' || value === 'joint' || value === 'target' || value === 'eye' || value === 'cloth') setTrack(value);
                    }}>
                      <LunarOption value="pivot">Pivot layer</LunarOption><LunarOption value="bone">Tulang</LunarOption>
                      <LunarOption value="joint" disabled={!layer.chains.length}>Sendi rantai</LunarOption>
                      <LunarOption value="target" disabled={layer.role !== 'arm' || !chain}>Pergelangan IK</LunarOption>
                      <LunarOption value="eye" disabled={!rig.eyes.length}>Titik mata</LunarOption>
                      {layer.role === 'cloth' && <LunarOption value="cloth">Batas kain</LunarOption>}
                    </LunarSelect>
                  </label>
                </div>
                {pointTrack === 'bone' && <div className="motion-fields">
                  <label>Tulang aktif
                    <LunarSelect value={boneIndex} onValueChange={selectedValue => setBoneId(Number(selectedValue))}>
                      {rig.bones.map((b, i) => <LunarOption key={i} value={i}>{b.name}</LunarOption>)}
                    </LunarSelect>
                  </label>
                  {bone && boneIndex > 0 && <label>Tulang induk
                    <LunarSelect value={bone.parent} onValueChange={selectedValue => {
                      const parent = Number(selectedValue);
                      if (!canParent(rig, boneIndex, parent)) return;
                      updateRig((old) => ({ ...old, bones: old.bones.map((item, i) =>
                        i === boneIndex ? { ...item, parent } : item) }));
                    }}>
                      {rig.bones.map((item, i) => canParent(rig, boneIndex, i)
                        ? <LunarOption key={i} value={i}>{item.name}</LunarOption> : null)}
                    </LunarSelect>
                  </label>}
                  {bone && boneIndex >= 5 && <button type="button" onClick={() => {
                    const reindex = (i: number) => {
                      const index = i === boneIndex ? bone.parent : i;
                      return index > boneIndex ? index - 1 : index;
                    };
                    updateRig((old) => ({ ...old,
                      bones: old.bones.filter((_, i) => i !== boneIndex).map((item) => ({ ...item, parent: reindex(item.parent) })),
                      layers: old.layers.map((item) => ({ ...item, bind: reindex(item.bind) })),
                    }));
                    setBoneId(reindex(bone.parent));
                  }}>Hapus tulang</button>}
                  <button type="button" disabled={!bone || rig.bones.length >= 64} onClick={() => {
                    if (!bone) return;
                    const index = rig.bones.length;
                    updateRig((old) => ({ ...old, bones: [...old.bones, { name: 'Bone ' + (index + 1), parent: boneIndex,
                      x: bone.x, y: Math.min(project.h, bone.y + project.h * 0.05) }] }));
                    setBoneId(index); setResult(undefined);
                  }}>Tambah tulang anak</button>
                </div>}
                {(pointTrack === 'joint' || pointTrack === 'target') && !!layer.chains.length && <div className="motion-fields">
                  <label>Rantai
                    <LunarSelect value={chainIndex} onValueChange={selectedValue => { setChainId(Number(selectedValue)); setJointId(track === 'target' ? 2 : 0); }}>
                      {layer.chains.map((_, i) => <LunarOption key={i} value={i}>{i + 1}</LunarOption>)}
                    </LunarSelect>
                  </label>
                  {pointTrack === 'joint' && <label>Sendi
                    <LunarSelect value={jointIndex} onValueChange={selectedValue => setJointId(Number(selectedValue))}>
                      {chain?.map((_, i) => <LunarOption key={i} value={i}>{layer.role === 'arm' ? ['Bahu', 'Siku', 'Pergelangan'][i] : i + 1}</LunarOption>)}
                    </LunarSelect>
                  </label>}
                </div>}
                {layer.role === 'eye' && activeBox && rig.eyes.length < 2 && <button type="button" onClick={() => {
                  updateRig((old) => ({ ...old, eyes: [...old.eyes, {
                    x: activeBox.x + activeBox.w * 0.75, y: activeBox.y + activeBox.h * 0.5,
                    w: Math.max(1, activeBox.w * 0.35), h: activeBox.h, dx: 0, dy: 0,
                    top: -0.5, bottom: 0.5, tilt: 0, limitX: 0.1, limitY: 0.08, enabled: true,
                  }] }));
                  setTrack('eye');
                  setEyeId(rig.eyes.length);
                }}>Tambah pusat mata</button>}
                {layer.role === 'eye' && eye && <details>
                  <summary>Pengaturan mata</summary>
                  <div className="motion-fields">
                    <label className="motion-check"><input type="checkbox" checked={eye.enabled} onChange={(event) => {
                      const enabled = event.target.checked;
                      updateRig((old) => ({ ...old, eyes: old.eyes.map((item, i) => i === eyeIndex ? { ...item, enabled } : item) }));
                    }} />Aktifkan kedip</label>
                    {eyeRanges.map(([key, label, min, max, step]) => <label key={key}>{label}
                      <input type="range" min={min} max={max} step={step} value={eye[key]} {...editRange(key)}
                        onChange={(event) => {
                          const value = event.target.valueAsNumber;
                          updateRig((old) => ({ ...old, eyes: old.eyes.map((item, i) => i === eyeIndex ? { ...item, [key]: value } : item) }), rangeGesture.current);
                        }} />
                    </label>)}
                  </div>
                </details>}
                {pointTrack === 'eye' && <label>Mata
                  <LunarSelect value={eyeIndex} onValueChange={selectedValue => setEyeId(Number(selectedValue))}>
                    {rig.eyes.map((_, i) => <LunarOption key={i} value={i}>{i + 1}</LunarOption>)}
                  </LunarSelect>
                </label>}
                {(layer.role === 'frontHair' || layer.role === 'backHair') && activeBox && <div className="motion-row">
                  <button type="button" disabled={layer.chains.length >= 8} onClick={() => {
                    const x = activeBox.x + activeBox.w / 2;
                    editLayer((item) => ({ ...item, chains: [...item.chains,
                      [{ x, y: activeBox.y }, { x, y: activeBox.y + activeBox.h }]] }));
                    setChainId(layer.chains.length);
                    setJointId(0);
                    setTrack('joint');
                  }}>Tambah rantai</button>
                  <button type="button" disabled={!chain} onClick={() => {
                    editLayer((item) => ({ ...item, chains: item.chains.filter((_, i) => i !== chainIndex) }));
                    setChainId(0);
                    setJointId(0);
                  }}>Hapus rantai</button>
                  {chain && <>
                    <button type="button" disabled={chain.length >= 16} onClick={() => {
                      const a = chain[chain.length - 2], b = chain[chain.length - 1];
                      editLayer((item) => ({ ...item, chains: item.chains.map((path, i) =>
                        i === chainIndex ? [...path.slice(0, -1), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b] : path) }));
                    }}>Tambah segmen</button>
                    <button type="button" disabled={chain.length <= 2} onClick={() =>
                      editLayer((item) => ({ ...item, chains: item.chains.map((path, i) =>
                        i === chainIndex ? [...path.slice(0, -2), path[path.length - 1]] : path) }))}>Hapus segmen</button>
                  </>}
                </div>}
                {advice && <details>
                  <summary>Asisten rig</summary>
                  <div className="motion-advice">
                    {advice.role && <p>{advice.role} · {rig.bones[advice.bind ?? -1]?.name ?? 'Tubuh otomatis'}
                      {matchesAdvice(layer, advice) ? ' · Aktif' : advice.uncertain ? ' · Perkiraan' : ' · Saran'}</p>}
                    <p>{advice.reason}</p>
                    {advice.role && !matchesAdvice(layer, advice) && <button type="button"
                      onClick={() => { if (advice.role) changeRole(selected, advice.role, advice); }}>Terapkan saran rig</button>}
                    {(layer.role === 'body' || layer.role === 'cloth') && (
                      <div className="motion-zoom">
                        {(!rig.evidence.neck) && <button type="button" onClick={() => focusJoint(3)}>Koreksi leher</button>}
                        {(!rig.evidence.chest) && <button type="button" onClick={() => focusJoint(2)}>Koreksi dada</button>}
                        {(!rig.evidence.hips) && <button type="button" onClick={() => focusJoint(1)}>Koreksi pinggul</button>}
                      </div>
                    )}
                    {layer.role === 'arm' && (!rig.evidence.shoulders || !layer.contact) && <p>Bahu perkiraan.</p>}
                  </div>
                </details>}
                {position && pointTrack !== 'cloth' && <div className="motion-fields">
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
                <div className="motion-row">
                  <button type="button" onClick={() => {
                    const original = baseRig.current;
                    const binding = original?.layers.find((item) => item.id === selected);
                    if (!original || !binding) return;
                    setPlacement(undefined);
                    updateRig((old) => ({ ...old, layers: old.layers.map((item) => item.id === selected ? binding : item),
                      eyes: layer.role === 'eye' || binding.role === 'eye' ? original.eyes : old.eyes }));
                  }}>Reset layer</button>
                  <button type="button" onClick={() => {
                    const original = baseRig.current;
                    if (!original) return;
                    setPlacement(undefined);
                    setView(fittedView);
                    updateRig(() => original);
                  }}>Reset rig</button>
                </div>
                {rigFiles}

              </>}
            </fieldset>)}
          {panel === 'video' && <fieldset disabled={busy} className="motion-fields">
            <h2>Pengaturan ekspor</h2>              <div className="motion-fields">
                <label>Format
                  <LunarSelect value={format} onValueChange={selectedValue => {
                    const value = selectedValue;
                    if (value !== 'webm' && value !== 'mp4' && value !== 'png' && value !== 'compatible') return;
                    setFormat(value); setResult(undefined);
                    if ((value === 'mp4' || value === 'compatible') && exportBg === 'clear') setExportBg('solid');
                  }}>
                    {Object.entries(media).map(([value, title]) => <LunarOption key={value} value={value}>{title}</LunarOption>)}
                  </LunarSelect>
                </label>
                <label>Latar ekspor
                  <LunarSelect value={exportBg} onValueChange={selectedValue => { setExportBg(selectedValue); setResult(undefined); }}>
                    <LunarOption value="clear" disabled={format === 'mp4' || format === 'compatible'}>Transparan</LunarOption>
                    <LunarOption value="solid">Warna pilihan</LunarOption><LunarOption value="chroma">Hijau · Chroma Key</LunarOption>
                  </LunarSelect>
                </label>
                <label>Durasi
                  <LunarSelect value={options.duration ?? 5} onValueChange={selectedValue => changeOptions({ duration: Number(selectedValue) })}>
                    {[4, 5, 6].map((seconds) => <LunarOption key={seconds} value={seconds}>{seconds} detik</LunarOption>)}
                  </LunarSelect>
                </label>
                <label>FPS
                  <LunarSelect value={fps} onValueChange={selectedValue => { setFps(Number(selectedValue)); setResult(undefined); }}>
                    <LunarOption value={30}>30 FPS</LunarOption><LunarOption value={60}>60 FPS</LunarOption>
                  </LunarSelect>
                </label>
                <label>Resolusi ekspor
                  <LunarSelect value={limit} onValueChange={selectedValue => { setLimit(Number(selectedValue)); setResult(undefined); }}>
                    <LunarOption value={4096}>Ukuran asli</LunarOption><LunarOption value={2048}>Maks. 2048 px</LunarOption>
                    <LunarOption value={1080}>Maks. 1080 px</LunarOption>
                  </LunarSelect>
                </label>
              </div>
            <details>
              <summary>Kinerja pratinjau</summary>
              <div className="motion-rig-file">
                <button type="button" disabled={!project} onClick={measurePreview}>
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

          </fieldset>}
        </section>
      </WorkspacePanel>
    </div>
  </section>;
}
