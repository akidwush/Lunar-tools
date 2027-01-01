import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { Activity, ChevronUp, Film, Layers, Spline } from 'lucide-react';

const tabs = [
  ['motion', 'Gerak', Activity],
  ['layers', 'Layer', Layers],
  ['rig', 'Rig', Spline],
  ['video', 'Video', Film],
] as const;

export type Panel = typeof tabs[number][0];
type Stop = 0 | 1 | 2;
const labels = ['Buka panel', 'Perbesar panel', 'Ciutkan panel'];

export default function WorkspacePanel({ workspace, active, onSelect, reveal, children }: {
  workspace: RefObject<HTMLDivElement | null>;
  active: Panel;
  onSelect: (panel: Panel) => void;
  reveal: number;
  children: ReactNode;
}) {
  const [stop, setStop] = useState<Stop>(1);
  const [height, setHeight] = useState(0);
  const [dragHeight, setDragHeight] = useState<number>();
  const swipe = useRef<{ id: number; y: number; height: number }>(undefined);
  const content = useRef<HTMLDivElement>(null);
  const full = Math.max(64, height - 62 - 260);
  const stops: Record<Stop, number> = { 0: 44, 1: Math.min(242, Math.max(58, full - 36), Math.max(58, Math.floor(height * 0.29))), 2: full };

  useEffect(() => {
    const screen = workspace.current;
    if (!screen) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(screen);
    return () => observer.disconnect();
  }, [workspace]);

  useEffect(() => {
    if (reveal) setStop((current) => current === 0 ? 1 : current);
  }, [reveal]);

  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [active]);

  function cycle() {
    setStop((current) => current === 2 ? 0 : current === 0 ? 1 : 2);
  }

  function end(event: PointerEvent<HTMLButtonElement>, commit: boolean) {
    const start = swipe.current;
    if (start?.id !== event.pointerId) return;
    swipe.current = undefined;
    setDragHeight(undefined);
    if (!commit) return;
    const delta = start.y - event.clientY;
    if (Math.abs(delta) < 6) {
      cycle();
      return;
    }
    const finalHeight = start.height + delta;
    const nearest = ([0, 1, 2] as const).reduce((best, level) =>
      Math.abs(finalHeight - stops[level]) < Math.abs(finalHeight - stops[best]) ? level : best, stop);
    setStop(nearest);
  }

  return <aside className="motion-panel" aria-label="Panel editor" data-collapsed={stop === 0 && dragHeight === undefined}
    data-dragging={dragHeight !== undefined}
    style={{ height: height ? `calc(${dragHeight ?? stops[stop]}px + var(--motion-nav))` : undefined }}>
    <button type="button" className="motion-grip" data-no-interaction-motion aria-label={labels[stop]} aria-expanded={stop !== 0}
      aria-controls="motion-panel-scroll" data-expanded={stop === 2}
      onPointerDown={(event) => {
        if (event.button !== 0 || swipe.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        swipe.current = { id: event.pointerId, y: event.clientY, height: stops[stop] };
      }}
      onPointerMove={(event) => {
        const start = swipe.current;
        if (start?.id !== event.pointerId) return;
        setDragHeight(Math.max(stops[0], Math.min(stops[2], start.height + start.y - event.clientY)));
      }}
      onPointerUp={(event) => end(event, true)} onPointerCancel={(event) => end(event, false)}
      onLostPointerCapture={(event) => end(event, false)}
      onClick={(event) => { if (!event.detail) cycle(); }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        setStop((current) => event.key === 'ArrowUp' ? current === 0 ? 1 : 2 : current === 2 ? 1 : 0);
      }}>
      <ChevronUp aria-hidden="true" size={18} />
    </button>
    <nav className="motion-panel-tabs" aria-label="Editor">
      {tabs.map(([id, name, Icon]) => <button type="button" key={id} aria-pressed={active === id}
        onClick={() => { onSelect(id); setStop((current) => current === 0 ? 1 : current); }}>
        <Icon size={20} aria-hidden="true" />{name}
      </button>)}
    </nav>
    <div id="motion-panel-scroll" className="motion-panel-scroll" ref={content}>{children}</div>
  </aside>;
}
