import type { Binding, Layer } from './types.ts';
import type { Options } from './simple.ts';
import { springResponse } from './core.ts';

const unit = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);

// Ignore stray pixels in the export. A disconnected detail well above the
// garment (e.g. a hat band on a coat layer) must not extend its hanging length.
export function garment(layer: Layer) {
  const main = layer.parts?.[0] || layer.box;
  const panels = (layer.parts || []).filter(
    (p) => p.area >= (layer.parts?.[0]?.area ?? main.w * main.h) * 0.06 && p.y + p.h > main.y && p.y < main.y + main.h,
  );
  if (!panels.length) return main;
  const x = Math.min(...panels.map((p) => p.x)),
    y = Math.min(...panels.map((p) => p.y));
  return {
    x,
    y,
    w: Math.max(...panels.map((p) => p.x + p.w)) - x,
    h: Math.max(...panels.map((p) => p.y + p.h)) - y,
  };
}

export function fabricDefaults(name: string) {
  if (/skirt|rok\b|cape|jubah|scarf|syal|selendang|mantle/i.test(name)) return { pin: 0.18, sway: 1.2 };
  if (/dress|gaun|coat|mantel|gamis/i.test(name)) return { pin: 0.4, sway: 1 };
  return { pin: 0.55, sway: 0.75 };
}

// Sample bottom contours once per layer. Smooth across small holes and use
// nearby columns for boundary vertices that lie just outside the alpha mask.
export function hemProfile(layer: Layer) {
  const b = garment(layer),
    { box, alpha } = layer;
  const ends = new Float32Array(b.w);
  for (let x = 0; x < b.w; x++) {
    for (let y = b.h - 1; y >= 0; y--) {
      if (alpha[(b.y - box.y + y) * box.w + b.x - box.x + x] >= 24) {
        ends[x] = y + 1;
        break;
      }
    }
  }
  const radius = Math.max(2, Math.round(b.w * 0.04)),
    hem = new Float32Array(b.w);
  for (let x = 0; x < b.w; x++) {
    let sum = 0,
      total = 0;
    for (let i = Math.max(0, x - radius); i <= Math.min(b.w - 1, x + radius); i++) {
      if (!ends[i]) continue;
      const weight = radius + 1 - Math.abs(x - i);
      sum += weight * ends[i];
      total += weight;
    }
    hem[x] = total ? sum / total : 0;
  }
  return { b, hem };
}
export function fabricWeights(layer: Layer, cfg: Binding, rest: Float32Array) {
  const { b, hem } = (layer.hemProfile ??= hemProfile(layer));
  const pin = b.h * (cfg.fabric || fabricDefaults(layer.name)).pin;
  const weights = new Float32Array((rest.length / 2) * 3);
  for (let i = 0; i < rest.length; i += 2) {
    const x = unit((rest[i] - b.x) / b.w);
    const span = hem[Math.round(x * (b.w - 1))] - pin;
    if (span <= 0) continue;
    const depth = unit((rest[i + 1] - b.y - pin) / span),
      k = (i / 2) * 3;
    weights[k] = span * ease(depth);
    weights[k + 1] = depth;
    weights[k + 2] = 2 * x - 1;
  }
  return weights;
}

// A periodic spring follows the torso at the fundamental frequency and
// responds to wind at twice that frequency. Lag increases down the fabric.
export function fabricPose(cfg: Binding, layer: Layer, p: number, o: Options) {
  const strength = (cfg.fabric || fabricDefaults(layer.name)).sway * o.cloth;
  const direction = (o.direction * Math.PI) / 180;
  return {
    sway: strength * 0.045 * o.motion * springResponse(p, o.duration, 0.96, 0.8, 1, -0.28),
    wind: strength * 0.052 * o.wind * springResponse(p, o.duration, 1.24, 0.72, 2, -0.5),
    ripple: strength * 0.023 * o.wind * springResponse(p, o.duration, 1.24, 0.72, 2, -0.5 - Math.PI / 2),
    dx: Math.cos(direction),
    dy: Math.sin(direction),
  };
}
