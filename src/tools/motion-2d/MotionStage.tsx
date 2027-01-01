import { useEffect, useMemo, useRef, type Dispatch, type PointerEvent, type RefObject, type SetStateAction } from 'react';
import { clamp, eyeParts } from './rig.ts';
import { fabricDefaults, garment } from './cloth.ts';
import { meshFor } from './mesh.ts';
import type { Binding, Box, Point, Project, Rig } from './types.ts';

export type View = Point & { scale: number };
export const fittedView: View = { x: 0, y: 0, scale: 1 };

function contain(view: View): View {
  const limit = (view.scale + 1) / 2 - 0.08;
  return { ...view, x: clamp(view.x, -limit, limit), y: clamp(view.y, -limit, limit) };
}

function zoomBetween(view: View, scale: number, start: Point, end: Point) {
  const next = clamp(view.scale * scale, 0.25, 24);
  const ratio = next / view.scale;
  return contain({ scale: next, x: end.x - 0.5 + (view.x + 0.5 - start.x) * ratio,
    y: end.y - 0.5 + (view.y + 0.5 - start.y) * ratio });
}

export function zoomView(view: View, ratio: number) {
  const center = { x: 0.5, y: 0.5 };
  return zoomBetween(view, ratio, center, center);
}

export function focusView(point: Point, project: Project, scale: number): View {
  return contain({ scale, x: (0.5 - point.x / project.w) * scale, y: (0.5 - point.y / project.h) * scale });
}

function distance(a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); }
function midpoint(a: Point, b: Point) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
function relative(point: Point, box: DOMRect) { return { x: point.x / box.width, y: point.y / box.height }; }
function docPoint(point: Point, box: DOMRect, view: View, project: Project) {
  const at = relative(point, box);
  return { x: ((at.x - 0.5 - view.x) / view.scale + 0.5) * project.w,
    y: ((at.y - 0.5 - view.y) / view.scale + 0.5) * project.h };
}

export type StagePoint = { point: Point } & (
  { track: 'pivot' | 'cloth' } | { track: 'bone' | 'eye'; index: number } |
  { track: 'joint'; chain: number; joint: number } | { track: 'target'; chain: number }
);

type GuideData = {
  rig: Rig;
  binding: Binding;
  box?: Box;
  guides: Record<'bone' | 'mesh' | 'pivot' | 'box', boolean>;
};

function RigGuides({ data, project, transform }: { data: GuideData; project: Project; transform: string }) {
  const { rig, binding, box, guides } = data;
  const layer = project.layers[binding.id];
  const fabric = binding.role === 'cloth' ? garment(layer) : undefined;
  const hem = fabric ? fabric.y + fabric.h * (binding.fabric ?? fabricDefaults(layer.name)).pin : 0;
  const mesh = useMemo(() => {
    if (!guides.mesh) return '';
    const parts = binding.role === 'eye' ? eyeParts(layer, rig.eyes) : [{ box: layer.box, eye: null }];
    const segments: string[] = [];
    for (const part of parts) {
      const { rest, indices } = meshFor(layer, binding, part.box, rig);
      const point = (index: number) => (rest[index * 2] + (part.eye?.dx ?? 0))
        + ' ' + (rest[index * 2 + 1] + (part.eye?.dy ?? 0));
      for (let i = 0; i < indices.length; i += 3) {
        segments.push('M' + point(indices[i]) + 'L' + point(indices[i + 1]) + 'L' + point(indices[i + 2]) + 'Z');
      }
    }
    return segments.join('');
  }, [binding, guides.mesh, layer, rig]);

  return <svg className="motion-guides" aria-hidden="true" viewBox={`0 0 ${project.w} ${project.h}`}
    style={{ transform }} fill="none" stroke="currentColor" strokeWidth="1.3">
    {guides.bone && <>
      {rig.bones.map((bone, index) => {
        const parent = rig.bones[bone.parent];
        return <g key={index}>
          {parent && <line x1={parent.x} x2={bone.x} y1={parent.y} y2={bone.y} />}
          <circle cx={bone.x} cy={bone.y} r={Math.max(project.w, project.h) / 105} />
        </g>;
      })}
      {binding.chains.map((path, index) => <g key={index}>
        <polyline points={path.map((p) => p.x + ',' + p.y).join(' ')} />
        {path.map((point, joint) => <circle key={joint} cx={point.x} cy={point.y}
          r={Math.max(project.w, project.h) / 110} />)}
      </g>)}
      {binding.targets?.map((point, index) => point && <circle key={index} cx={point.x} cy={point.y}
        r={Math.max(project.w, project.h) / 70} strokeDasharray="2 2" />)}
      {binding.role === 'eye' && rig.eyes.map((eye, index) => <circle key={index} cx={eye.x} cy={eye.y}
        r={Math.max(project.w, project.h) / 95} />)}
    </>}
    {guides.bone && fabric && <line x1={fabric.x} x2={fabric.x + fabric.w} y1={hem} y2={hem} strokeDasharray="5 3" />}
    {guides.mesh && <path d={mesh} />}
    {guides.box && box && <rect x={box.x} y={box.y} width={box.w} height={box.h} strokeDasharray="4 3" />}
    {guides.pivot && <circle cx={binding.pivot.x} cy={binding.pivot.y}
      r={Math.max(project.w, project.h) / 65} />}
  </svg>;
}

type Props = {
  project: Project;
  stage: RefObject<HTMLDivElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  view: View;
  setView: Dispatch<SetStateAction<View>>;
  handle?: Point;
  guideData?: GuideData;
  markers?: Point[];
  disabled: boolean;
  onSelectPoint: (target: StagePoint) => void;
  onPreview: (point?: Point) => void;
  onCommit: (point: Point) => void;
  onPick: (point: Point) => void;
};

export default function MotionStage({ project, stage, canvas, view, setView, handle, guideData, markers, disabled,
  onSelectPoint, onPreview, onCommit, onPick }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const tap = useRef<Point>(undefined);
  const drag = useRef<{ id: number; start: Point; original: Point; draft?: Point }>(undefined);

  useEffect(() => {
    const element = stage.current;
    if (!element || disabled) return;
    function wheel(event: WheelEvent) {
      if (!element) return;
      event.preventDefault();
      const box = frame.current?.getBoundingClientRect();
      if (!box?.width || !box.height) return;
      const anchor = relative({ x: event.clientX - box.left, y: event.clientY - box.top }, box);
      const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1;
      const ratio = Math.exp(-event.deltaY * multiplier * 0.001);
      setView((current) => zoomBetween(current, ratio, anchor, anchor));
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [disabled, setView, stage]);

  function finish(event: PointerEvent<HTMLDivElement>, cancel: boolean) {
    if (!pointers.current.delete(event.pointerId)) return;
    if (drag.current?.id === event.pointerId) {
      const { draft } = drag.current;
      drag.current = undefined;
      onPreview();
      if (!cancel && draft) onCommit(draft);
    } else if (!cancel && tap.current && !pointers.current.size) {
      const box = frame.current?.getBoundingClientRect();
      if (!box?.width || !box.height) return;
      onPick(docPoint({ x: event.clientX - box.left, y: event.clientY - box.top }, box, view, project));
    }
    tap.current = undefined;
  }

  const screen = (p: Point) => ({ x: 0.5 + view.x + (p.x / project.w - 0.5) * view.scale,
    y: 0.5 + view.y + (p.y / project.h - 0.5) * view.scale });
  const handleAt = handle && screen(handle);
  const transform = `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.scale})`;
  function pickGuide(at: Point, box: DOMRect, threshold: number) {
    if (!guideData || markers) return;
    const { rig, binding, guides } = guideData;
    const targets: StagePoint[] = [];
    if (guides.pivot) targets.push({ track: 'pivot', point: binding.pivot });
    if (guides.bone) {
      rig.bones.forEach((point, index) => targets.push({ track: 'bone', point, index }));
      if (binding.role === 'eye') rig.eyes.forEach((point, index) => targets.push({ track: 'eye', point, index }));
      binding.chains.forEach((path, chain) => {
        path.forEach((point, joint) => targets.push({ track: 'joint', point, chain, joint }));
        const point = binding.targets?.[chain];
        if (point) targets.push({ track: 'target', point, chain });
      });
    }
    if (guides.bone && binding.role === 'cloth') {
      const item = project.layers[binding.id];
      const bounds = garment(item);
      const y = bounds.y + bounds.h * (binding.fabric ?? fabricDefaults(item.name)).pin;
      const aim = docPoint(at, box, view, project);
      if (aim.x >= bounds.x && aim.x <= bounds.x + bounds.w) targets.push({ track: 'cloth', point: { x: aim.x, y } });
    }
    let nearest: StagePoint | undefined;
    for (const candidate of targets) {
      const here = screen(candidate.point);
      const offset = distance(at, { x: here.x * box.width, y: here.y * box.height });
      if (offset >= threshold) continue;
      threshold = offset;
      nearest = candidate;
    }
    return nearest;
  }
  return (
    <div ref={stage} className="motion-stage"
      data-editing={!!handle} data-zoom={Math.round(view.scale * 100)}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0 || pointers.current.size >= 2) return;
        const box = frame.current?.getBoundingClientRect();
      if (!box?.width || !box.height) return;
        const at = { x: event.clientX - box.left, y: event.clientY - box.top };
        event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, at);
        if (pointers.current.size === 2) {
          tap.current = undefined;
          drag.current = undefined;
          onPreview();
        } else {
          tap.current = at;
          const threshold = event.pointerType === 'touch' ? 22 : 15;
          const selected = handle && handleAt && distance(at, { x: handleAt.x * box.width, y: handleAt.y * box.height }) <= threshold;
          const target = !selected ? pickGuide(at, box, threshold) : undefined;
          const original = selected ? handle : target?.point;
          if (target) onSelectPoint(target);
          if (original) {
            drag.current = { id: event.pointerId, start: at, original };
            tap.current = undefined;
          }
        }
      }}
      onPointerMove={(event) => {
        const before = pointers.current.get(event.pointerId);
        if (!before) return;
        const box = frame.current?.getBoundingClientRect();
      if (!box?.width || !box.height) return;
        const at = { x: event.clientX - box.left, y: event.clientY - box.top };
        const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
        pointers.current.set(event.pointerId, at);
        if (tap.current && distance(tap.current, at) > 6) tap.current = undefined;
        if (other) {
          const ratio = distance(at, other) / Math.max(1, distance(before, other));
          const start = relative(midpoint(before, other), box), end = relative(midpoint(at, other), box);
          setView((current) => zoomBetween(current, ratio, start, end));
        } else if (drag.current?.id === event.pointerId) {
          const { start, original } = drag.current;
          if (!drag.current.draft && distance(start, at) < 3) return;
          const point = {
            x: Math.round(clamp(original.x + (at.x - start.x) / box.width / view.scale * project.w, 0, project.w)),
            y: Math.round(clamp(original.y + (at.y - start.y) / box.height / view.scale * project.h, 0, project.h)),
          };
          drag.current.draft = point;
          onPreview(point);
        } else {
          if (tap.current) return;
          const delta = relative({ x: at.x - before.x, y: at.y - before.y }, box);
          setView((current) => contain({ ...current, x: current.x + delta.x, y: current.y + delta.y }));
        }
      }}
      onPointerUp={(event) => finish(event, disabled)}
      onPointerCancel={(event) => finish(event, true)}
      onLostPointerCapture={(event) => finish(event, true)}>
      <div ref={frame} className="motion-canvas-fit"
        style={{ aspectRatio: project.w + ' / ' + project.h, width: `min(100cqw, calc(100cqh * ${project.w / project.h}))` }}>
      <canvas ref={canvas} aria-label="Pratinjau Motion 2D"
        style={{ transform }} />
      {guideData && !markers && <RigGuides data={guideData} project={project} transform={transform} />}
      {handleAt && <span aria-hidden="true" className="motion-point"
        style={{ left: handleAt.x * 100 + '%', top: handleAt.y * 100 + '%' }} />}
      {markers?.map((marker, i) => {
        const at = screen(marker);
        return <span key={i} aria-hidden="true" className="motion-point" data-placement="true"
          style={{ left: at.x * 100 + '%', top: at.y * 100 + '%' }}>{i + 1}</span>;
      })}
      </div>
    </div>
  );
}
