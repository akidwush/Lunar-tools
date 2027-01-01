import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { useDeliberateButtonTap } from '../../platform/motion/useDeliberateButtonTap';

type Point = { x: number; y: number };
type View = Point & { scale: number };
const initial: View = { x: 0, y: 0, scale: 1 };
const MAX_ZOOM = 10;
const zoomLimit = (scale: number) => Math.max(1, Math.min(MAX_ZOOM, scale));
const point = (e: { clientX: number; clientY: number }): Point => ({ x: e.clientX, y: e.clientY });
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function useImagePreview(enabled: boolean) {
  const viewport = useRef<HTMLDivElement>(null);
  const live = useRef(initial);
  const [view, setView] = useState(initial);
  const pointers = useRef(new Map<number, Point>());

  function update(next: View) {
    const stage = viewport.current;
    if (!stage) return;
    const scale = zoomLimit(next.scale);
    const maxX = stage.clientWidth * (scale - 1) / 2;
    const maxY = stage.clientHeight * (scale - 1) / 2;
    live.current = { scale, x: Math.max(-maxX, Math.min(maxX, next.x)), y: Math.max(-maxY, Math.min(maxY, next.y)) };
    setView(live.current);
  }

  function fit() {
    pointers.current.clear();
    live.current = initial;
    setView(initial);
  }

  function zoom(factor: number, from?: Point, to = from) {
    const current = live.current;
    const scale = zoomLimit(current.scale * factor);
    if (!from || !to || !viewport.current) {
      update({ ...current, scale });
      return;
    }
    const bounds = viewport.current.getBoundingClientRect();
    const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    const ratio = scale / current.scale;
    update({ scale,
      x: to.x - center.x + (current.x - from.x + center.x) * ratio,
      y: to.y - center.y + (current.y - from.y + center.y) * ratio });
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!enabled || e.button !== 0 || pointers.current.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, point(e));
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(e.pointerId);
    if (!enabled || !previous) return;
    const next = point(e);
    pointers.current.set(e.pointerId, next);
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      if (before > 0) zoom(Math.hypot(next.x - other.x, next.y - other.y) / before, midpoint(previous, other), midpoint(next, other));
    } else if (live.current.scale > 1) {
      update({ ...live.current, x: live.current.x + next.x - previous.x, y: live.current.y + next.y - previous.y });
    }
  }

  const end = (e: PointerEvent<HTMLDivElement>) => { pointers.current.delete(e.pointerId); };
  useEffect(() => {
    const stage = viewport.current;
    if (!stage || !enabled) {
      pointers.current.clear();
      return;
    }
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(Math.exp(-event.deltaY * .002), point(event));
    };
    stage.addEventListener('wheel', wheel, { passive: false });
    return () => stage.removeEventListener('wheel', wheel);
  }, [enabled]);
  const style: CSSProperties = { transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')' };
  return { viewport, view, style, fit, zoom, handlers: { onPointerDown, onPointerMove,
    onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end } };
}

export function ImageZoom({ preview }: { preview: ReturnType<typeof useImagePreview> }) {
  const tap = useDeliberateButtonTap();
  return <div className="image-workspace-zoom" role="group" aria-label="Zoom pratinjau">
    <button type="button" className="tool-quiet" aria-label="Perkecil zoom" disabled={preview.view.scale <= 1} {...tap(() => preview.zoom(1 / 1.25))}>
      <Minus size={18} aria-hidden="true"/>
    </button>
    <output aria-label="Tingkat zoom">{Math.round(preview.view.scale * 100)}%</output>
    <button type="button" className="tool-quiet" aria-label="Perbesar zoom" disabled={preview.view.scale >= MAX_ZOOM} {...tap(() => preview.zoom(1.25))}>
      <Plus size={18} aria-hidden="true"/>
    </button>
    <button type="button" className="tool-quiet" aria-label="Sesuaikan canvas" {...tap(preview.fit)}><Maximize size={18} aria-hidden="true"/></button>
  </div>;
}
