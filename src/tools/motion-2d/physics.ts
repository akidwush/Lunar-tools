import type { Bone, Box, Point } from './types.ts';
export type MotionPhysics = typeof defaults & { nod?: boolean };
import { poseRig } from './core.ts';
import { clamp } from './rig.ts';
const TAU = 2 * Math.PI,
  Hz = 60;
export const defaults = {
  duration: 5,
  wind: 0.65,
  direction: 0,
  turbulence: 0.35,
  stiffness: 0.55,
  flexibility: 0.6,
  damping: 0.55,
  inertia: 0.75,
  wave: 0.8,
  frequency: 2,
  gravity: 1,
  motion: 1,
  breath: 1,
  head: 0.75,
  collision: false,
  propagation: 1,
};
const physicsFields = Object.keys(defaults).filter(isPhysicsField);
function isPhysicsField(key: string): key is keyof typeof defaults {
  return Object.hasOwn(defaults, key);
}
export function physicsKey(o: MotionPhysics) {
  let key = '';
  for (const field of physicsFields) key += ',' + (o[field] ?? defaults[field]);
  return key + ',' + !!o.nod;
}

// Head-local Verlet integration. Cache a settled cycle in rest-space offsets.
// Both preview and offline encoding can seek without mutating the integrator.
export function anchorMotion(bones: Bone[], bind: number, o: MotionPhysics) {
  const count = Hz * o.duration,
    values = new Float64Array(count * 6);
  if (bind < 0) return values;
  // Sample once per parent, even if several locks share that parent.
  const matrices = Array.from(
    { length: count },
    (_, i) => poseRig(bones, (i * TAU) / count, o.motion, o.head, o.breath, o.nod)[bind],
  );
  for (let i = 0; i < count; i++) {
    const a = matrices[(i + count - 1) % count],
      b = matrices[i],
      c = matrices[(i + 1) % count];
    for (let j = 0; j < 6; j++) values[6 * i + j] = (a[j] - 2 * b[j] + c[j]) * Hz * Hz;
  }
  return values;
}
export function bake(path: Point[], face: Box, options: Partial<MotionPhysics> = {}, driver?: Float64Array) {
  const o = { ...defaults, ...options },
    frames = o.duration * Hz,
    size = path.length * 2;
  const rest = Float64Array.from(path.flatMap((p) => [p.x, p.y]));
  const pos = rest.slice(),
    prev = rest.slice(),
    lengths = new Float64Array(path.length),
    arc = new Float64Array(path.length);
  const data = new Float32Array(size * (frames + 1)),
    sample = new Float32Array(size);
  let length = 0;
  for (let k = 2; k < size; k += 2) {
    lengths[k / 2] = Math.max(0.001, Math.hypot(rest[k] - rest[k - 2], rest[k + 1] - rest[k - 1]));
    length += lengths[k / 2];
    arc[k / 2] = length;
  }
  const scale = clamp(length / face.h, 0.18, 4),
    mass = 0.7 + 0.34 * scale;
  const drag = Math.exp(-(3 + o.damping * 15) / Hz / mass);
  const kRest = (34 + 130 * o.stiffness) / (mass * (0.5 + o.flexibility));
  const passes = path.length > 7 ? 5 : 3,
    angle = (o.direction * TAU) / 360,
    wx = Math.cos(angle),
    wy = Math.sin(angle);
  const seed = ((rest[0] - face.x) / face.w) * 2.2,
    step = 1 / (Hz * Hz);
  const bend = 0.02 + 0.15 * o.stiffness * (1 - 0.65 * o.flexibility);
  const freq = Math.max(1, Math.round(o.frequency));
  const travelScale = clamp(o.propagation, 0, 2);
  // Cache per-knot properties once. Longer free spans have greater inertia,
  // while the crown resists gusts and retains its drawn curvature.
  const knots = path.map((point, i) => {
    const s = arc[i] / length;
    const compliance = 0.3 + 0.7 * s;
    return {
      s,
      delay: travelScale * s * (0.22 + 0.14 * scale),
      drag: drag ** (1.22 - 0.34 * s),
      spring: kRest * (1.35 - 0.55 * s),
      windScale: compliance * (1 + 0.45 * s),
      phase: ((point.x - face.x) / Math.max(1, face.w)) * 1.4,
    };
  });
  for (let frame = -2 * frames; frame <= frames; frame++) {
    const p = (TAU * frame) / frames;
    const j = 6 * ((frame + 2 * frames) % frames);
    for (let k = 2; k < size; k += 2) {
      const { s, delay, drag, spring, windScale, phase } = knots[k / 2];
      const x = pos[k],
        y = pos[k + 1];
      // Rigid rotation accelerates each point differently, even when the
      // root is exactly on the pivot. Evaluate the parent field at each knot.
      const accelX = driver ? driver[j] * rest[k] + driver[j + 2] * rest[k + 1] + driver[j + 4] : 0;
      const accelY = driver ? driver[j + 1] * rest[k] + driver[j + 3] * rest[k + 1] + driver[j + 5] : 0;
      const wave =
        Math.sin(freq * p - delay + seed * 0.22) + 0.26 * Math.sin((freq + 1) * p - delay * 1.8 + seed);
      const gust =
        o.turbulence * Math.sin(3 * p + (rest[k] / face.w) * 3 - delay) * Math.cos(p - seed) +
        0.18 * o.turbulence * Math.sin((freq + 2) * p + phase - 2 * delay);
      const wind =
        (length / Math.max(1, mass * 0.75)) *
        o.wind *
        (0.25 + o.flexibility) *
        (0.62 + o.wave * 2.45 * wave + gust * 1.6) *
        windScale;
      const ax = wind * wx - accelX * o.inertia * (0.6 + s) - spring * (x - rest[k]);
      const ay =
        wind * wy + length * o.gravity * 0.86 - accelY * o.inertia * (0.6 + s) - spring * (y - rest[k + 1]);
      pos[k] += drag * (x - prev[k]) + ax * step;
      pos[k + 1] += drag * (y - prev[k + 1]) + ay * step;
      prev[k] = x;
      prev[k + 1] = y;
    }
    for (let pass = 0; pass < passes; pass++) {
      // Relax the change in curvature relative to the drawn strand.
      for (let k = 2; k < size - 2; k++) {
        pos[k] += bend * (pos[k - 2] - rest[k - 2] + (pos[k + 2] - rest[k + 2]) - 2 * (pos[k] - rest[k]));
      }
      for (let k = 2; k < size; k += 2) {
        if (o.collision) {
          const rx = face.w * 0.44,
            ry = face.h * 0.48;
          const dx = (pos[k] - face.x) / rx,
            dy = (pos[k + 1] - face.y) / ry,
            d = Math.hypot(dx, dy);
          if (d > 0 && d < 1 && Math.hypot((rest[k] - face.x) / rx, (rest[k + 1] - face.y) / ry) >= 1) {
            pos[k] = face.x + (dx * rx) / d;
            pos[k + 1] = face.y + (dy * ry) / d;
          }
        }
        const dx = pos[k] - pos[k - 2],
          dy = pos[k + 1] - pos[k - 1];
        const err =
          (1 - lengths[k / 2] / Math.max(0.001, Math.hypot(dx, dy))) *
          (k === 2 || pass === passes - 1 ? 1 : 0.5);
        pos[k] -= dx * err;
        pos[k + 1] -= dy * err;
        if (k > 2 && pass !== passes - 1) {
          pos[k - 2] += dx * err;
          pos[k - 1] += dy * err;
        }
      }
    }
    if (frame >= 0) for (let k = 0; k < size; k++) data[frame * size + k] = pos[k] - rest[k];
  }
  // Smoothly remove any residual drift, without a duplicated export frame.
  for (let k = 0; k < size; k++) {
    const drift = data[frames * size + k] - data[k];
    for (let f = 1; f <= frames; f++) {
      const t = f / frames;
      data[f * size + k] -= drift * t * t * (3 - 2 * t);
    }
  }
  // Distance projection transmits a gust almost instantly down a long lock.
  // Transport the settled transverse offsets at finite speed. Read wrapped
  // history at each knot's arc length and re-project onto its parent circle.
  const history = data.slice(0, frames * size);
  const travel = Math.min(
    (0.45 * frames) / freq,
    (travelScale * Hz * scale * (0.17 + 0.14 * o.inertia) * (0.7 + o.flexibility)) / (1 + 0.7 * o.stiffness),
  );
  for (let frame = 0; frame < frames; frame++) {
    const row = frame * size;
    for (let k = 2; k < size; k += 2) {
      const t = frame + frames - (travel * arc[k / 2]) / length;
      const f = Math.floor(t),
        blend = t - f;
      const lo = (f % frames) * size + k,
        hi = ((f + 1) % frames) * size + k;
      const px = rest[k - 2] + data[row + k - 2],
        py = rest[k - 1] + data[row + k - 1];
      const dx = rest[k] + history[lo] + (history[hi] - history[lo]) * blend - px;
      const dy = rest[k + 1] + history[lo + 1] + (history[hi + 1] - history[lo + 1]) * blend - py;
      const ratio = lengths[k / 2] / Math.max(0.001, Math.hypot(dx, dy));
      data[row + k] = px + dx * ratio - rest[k];
      data[row + k + 1] = py + dy * ratio - rest[k + 1];
    }
  }
  data.copyWithin(frames * size, 0, size);
  return { data, size, frames, sample };
}
export function lookup(cache: ReturnType<typeof bake>, t: number) {
  const { data, size, frames, sample } = cache,
    frame = (t - Math.floor(t)) * frames,
    i = Math.min(frames - 1, Math.floor(frame)),
    mix = frame - i;
  for (let k = 0; k < size; k++) {
    // Periodic cubic interpolation keeps velocity continuous across the seam.
    const a = i * size + k;
    const prev = data[((i + frames - 1) % frames) * size + k],
      next = data[((i + 2) % frames) * size + k];
    const x = data[a],
      y = data[a + size];
    sample[k] =
      x +
      0.5 * mix * (y - prev + mix * (2 * prev - 5 * x + 4 * y - next + mix * (3 * (x - y) + next - prev)));
  }
  return sample;
}
