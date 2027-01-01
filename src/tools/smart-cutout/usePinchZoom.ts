import { useEffect, useLayoutEffect, useRef, useState } from 'react';

type Point = { x: number; y: number };
type Pinch = { distance: number; zoom: number; origin: Point };
type View = { zoom: number; anchor?: { origin: Point; center: Point } };

export function usePinchZoom(enabled: boolean) {
  const viewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<View>({ zoom: 1 });
  const zoom = useRef(1);

  function change(view: View) {
    zoom.current = view.zoom;
    setView(view);
  }

  useLayoutEffect(() => {
    if (!view.anchor || !viewport.current || !stage.current) return;
    const { center, origin } = view.anchor;
    const bounds = stage.current.getBoundingClientRect();
    viewport.current.scrollLeft += bounds.left + bounds.width * origin.x - center.x;
    viewport.current.scrollTop += bounds.top + bounds.height * origin.y - center.y;
  }, [view]);

  useEffect(() => {
    const container = viewport.current;
    if (!enabled || !container) return;
    let pinch: Pinch | undefined;
    function measure(touches: TouchList) {
      const [a, b] = [touches[0], touches[1]];
      return {
        distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
        center: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 },
      };
    }
    function start(event: TouchEvent) {
      if (event.touches.length !== 2 || !stage.current) return;
      const bounds = stage.current.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const { center, distance } = measure(event.touches);
      pinch = {
        distance,
        zoom: zoom.current,
        origin: { x: (center.x - bounds.left) / bounds.width, y: (center.y - bounds.top) / bounds.height },
      };
      event.preventDefault();
    }
    function move(event: TouchEvent) {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const { center, distance } = measure(event.touches);
      change({
        zoom: Math.min(4, Math.max(1, pinch.zoom * distance / pinch.distance)),
        anchor: { origin: pinch.origin, center },
      });
    }
    function end(event: TouchEvent) {
      if (!pinch) return;
      event.preventDefault();
      if (event.touches.length === 0 || event.type === 'touchcancel') pinch = undefined;
    }
    container.addEventListener('touchstart', start, { passive: false });
    container.addEventListener('touchmove', move, { passive: false });
    container.addEventListener('touchend', end, { passive: false });
    container.addEventListener('touchcancel', end, { passive: false });
    return () => {
      container.removeEventListener('touchstart', start);
      container.removeEventListener('touchmove', move);
      container.removeEventListener('touchend', end);
      container.removeEventListener('touchcancel', end);
    };
  }, [enabled]);

  return { viewport, stage, zoom: view.zoom, setZoom: (zoom: number) => change({ zoom }) };
}
