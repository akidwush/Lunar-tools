import { useEffect, useRef, type Dispatch, type PointerEvent, type RefObject, type SetStateAction } from 'react';
import { clamp } from './rig.ts';
import type { Point, Project } from './types.ts';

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

type Props = {
  project: Project;
  stage: RefObject<HTMLDivElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  view: View;
  setView: Dispatch<SetStateAction<View>>;
  handle?: Point;
  markers?: Point[];
  disabled: boolean;
  onPreview: (point?: Point) => void;
  onCommit: (point: Point) => void;
  onPick: (point: Point) => void;
};

export default function MotionStage({ project, stage, canvas, view, setView, handle, markers, disabled,
  onPreview, onCommit, onPick }: Props) {
  const pointers = useRef(new Map<number, Point>());
  const tap = useRef<Point>(undefined);
  const drag = useRef<{ id: number; start: Point; original: Point; draft?: Point }>(undefined);

  useEffect(() => {
    const element = stage.current;
    if (!element || disabled) return;
    function wheel(event: WheelEvent) {
      if (!element) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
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
      const box = event.currentTarget.getBoundingClientRect();
      onPick(docPoint({ x: event.clientX - box.left, y: event.clientY - box.top }, box, view, project));
    }
    tap.current = undefined;
  }

  const screen = (p: Point) => ({ x: 0.5 + view.x + (p.x / project.w - 0.5) * view.scale,
    y: 0.5 + view.y + (p.y / project.h - 0.5) * view.scale });
  const handleAt = handle && screen(handle);
  return (
    <div ref={stage} className="motion-stage" style={{ aspectRatio: project.w + ' / ' + project.h, width: 'min(100%, calc(72dvh * ' + project.w / project.h + '))' }}
      data-editing={!!handle} data-zoom={Math.round(view.scale * 100)}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0 || pointers.current.size >= 2) return;
        const box = event.currentTarget.getBoundingClientRect();
        const at = { x: event.clientX - box.left, y: event.clientY - box.top };
        event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, at);
        if (pointers.current.size === 2) {
          tap.current = undefined;
          drag.current = undefined;
          onPreview();
        } else {
          tap.current = at;
          if (handle && handleAt && distance(at, { x: handleAt.x * box.width, y: handleAt.y * box.height }) <= (event.pointerType === 'touch' ? 22 : 15)) {
            drag.current = { id: event.pointerId, start: at, original: handle };
            tap.current = undefined;
          }
        }
      }}
      onPointerMove={(event) => {
        const before = pointers.current.get(event.pointerId);
        if (!before) return;
        const box = event.currentTarget.getBoundingClientRect();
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
      <canvas ref={canvas} aria-label="Pratinjau Motion 2D"
        style={{ transform: `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.scale})` }} />
      {handleAt && <span aria-hidden="true" className="motion-point"
        style={{ left: handleAt.x * 100 + '%', top: handleAt.y * 100 + '%' }} />}
      {markers?.map((marker, i) => {
        const at = screen(marker);
        return <span key={i} aria-hidden="true" className="motion-point" data-placement="true"
          style={{ left: at.x * 100 + '%', top: at.y * 100 + '%' }}>{i + 1}</span>;
      })}
    </div>
  );
}
