import type { Affine, Binding, Box, Component, Layer, Point, Role } from './types.ts';
import type { Options } from './simple.ts';
// Local joints use canvas coordinates, so they survive resizing and rig JSON round trips.
import { multiplyAffine, springResponse } from './core.ts';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const center = (b: Box) => b.x + b.w / 2;
const accessoryStrength = { headwear: 0.105, necklace: 0.055, ribbon: 0.16, earring: 0.19, ornament: 0.12 };
export const accessory = (role: Role): role is keyof typeof accessoryStrength => Object.hasOwn(accessoryStrength, role);
export const articulated = (role: Role) => role === 'arm' || accessory(role);

// Find a gap between sleeves even when the hands touch. Ignore near-transparent
// export residue and inspect the lower half separately from the fingertips.
function sleeveGap(l: Layer, b: Box) {
  const bins = new Uint32Array(b.w);
  for (let y = Math.floor(b.h * 0.57); y < b.h; y++)
    for (let x = 0; x < b.w; x++)
      if (l.alpha[(b.y - l.box.y + y) * l.box.w + b.x - l.box.x + x] >= 32) bins[x]++;
  let split = null,
    longest = 0,
    run = 0;
  for (let i = 0; i < bins.length; i++) {
    run = bins[i] < b.h * 0.035 ? run + 1 : 0;
    const mid = i - run / 2;
    if (run > longest && mid > 0.26 * b.w && mid < 0.74 * b.w) {
      longest = run;
      split = b.x + Math.round(mid);
    }
  }
  return longest > b.w * 0.055 ? split : null;
}

function band(l: Layer, b: Box, low: number, high: number, side = 0) {
  let sum = 0,
    count = 0;
  for (let y = Math.floor(b.h * low); y < b.h * high; y++)
    for (let x = 0; x < b.w; x++) {
      if (side && side * (x - b.w * 0.5) < 0) continue;
      if (l.alpha[(b.y - l.box.y + y) * l.box.w + b.x - l.box.x + x] >= 32) {
        count++;
        sum += x;
      }
    }
  return count ? b.x + sum / count : center(b);
}

// When a raised hand overlaps the upper arm, the shortest connected
// path skips the forearm. Look for separated fingertips merging into a
// palm above the shoulder before treating the low endpoint as an elbow.
function foldedWrist(layer: Layer, box: Box, shoulder: Point, end: Point) {
  const { x, y, w, h } = box;
  if (shoulder.y - y < h * 0.22 || end.y - y < h * 0.72 || w < h * 0.32 || h < 24) return null;
  let fingers = 0,
    last = 0;
  for (let j = 0; j < Math.min(h * 0.32, shoulder.y - y); j++) {
    const offset = (y - layer.box.y + j) * layer.box.w + x - layer.box.x;
    let runs = 0,
      run = 0;
    for (let i = 0; i < w; i++) {
      run = layer.alpha[offset + i] >= 48 ? run + 1 : 0;
      if (run === Math.max(1, Math.round(w * 0.018))) runs++;
    }
    if (runs >= 3) {
      fingers++;
      last = j;
    }
  }
  if (fingers < Math.max(2, h * 0.025)) return null;
  const t = Math.min((shoulder.y - y) / h - 0.04, last / h + 0.055);
  const wrist = { x: band(layer, box, t - 0.035, t + 0.035, Math.sign(end.x - shoulder.x)), y: y + t * h };
  if (Math.abs(wrist.x - shoulder.x) < 0.14 * w || Math.abs(wrist.x - end.x) > 0.58 * w) return null;
  return wrist;
}

// Measure along the connected silhouette, so a raised wrist can be above
// either joint. The empty border keeps the eight-neighbour walk in bounds.
function traceArm(layer: Layer, box: Box, origin: Point) {
  const step = Math.ceil(Math.max(box.w, box.h) / 160);
  const stride = Math.ceil(box.w / step) + 2;
  const cells = new Int32Array(stride * (Math.ceil(box.h / step) + 2));
  let nearest = Infinity,
    start = 0;
  for (let y = 0; y < box.h; y++) {
    const row = (box.y + y - layer.box.y) * layer.box.w + box.x - layer.box.x;
    for (let x = 0; x < box.w; x++) {
      if (layer.alpha[row + x] < 32) continue;
      const k = (1 + Math.floor(y / step)) * stride + 1 + Math.floor(x / step);
      if (cells[k]) continue;
      cells[k] = -1;
      const d = (box.x + x - origin.x) ** 2 + (box.y + y - origin.y) ** 2;
      if (d < nearest) {
        start = k;
        nearest = d;
      }
    }
  }
  if (!start) return null;
  const queue = new Int32Array(cells.length);
  queue[0] = start;
  cells[start] = 1;
  let count = 1;
  const offsets = [-stride - 1, -stride, -stride + 1, -1, 1, stride - 1, stride, stride + 1];
  for (let i = 0; i < count; i++) {
    const k = queue[i];
    for (const delta of offsets) {
      const next = k + delta;
      if (cells[next] !== -1) continue;
      cells[next] = cells[k] + 1;
      queue[count++] = next;
    }
  }
  const length = cells[queue[count - 1]];
  if (length < 8 || length * step < Math.max(box.w, box.h) * 0.55) return null;
  const slices = Array.from({ length: 11 }, () => ({ x: 0, y: 0, n: 0 }));
  for (let i = 0; i < count; i++) {
    const k = queue[i];
    const slice = slices[Math.round((10 * (cells[k] - 1)) / (length - 1))];
    slice.x += box.x + Math.min(box.w - 1, ((k % stride) - 0.5) * step);
    slice.y += box.y + Math.min(box.h - 1, (Math.floor(k / stride) - 0.5) * step);
    slice.n++;
  }
  const points = slices.map((s) => (s.n ? { x: s.x / s.n, y: s.y / s.n } : null));
  const shoulder = points[0],
    wrist = points[8] || points[9];
  if (!shoulder || !wrist) return null;
  const end = wrist.y < box.y + box.h * 0.72 ? points[9] || wrist : wrist;
  const palm = foldedWrist(layer, box, shoulder, end);
  if (palm) return [shoulder, end, palm];
  let elbow,
    best = -Infinity;
  for (let i = 3; i <= 6; i++) {
    const p = points[i];
    if (!p) continue;
    const score = segment(shoulder, wrist, p.x, p.y).d - Math.abs(i - 4.5) * step * length * 0.045;
    if (score > best) {
      best = score;
      elbow = p;
    }
  }
  return elbow ? [shoulder, elbow, wrist] : null;
}

function arms(l: Layer, parts: Component[], chest: Point, shoulderLine: Point & { radius: number }): Point[][] {
  const b = parts[0];
  const other = parts.find(
    (p) => p.area > b.area * 0.18 && Math.abs(center(p) - center(b)) > (p.w + b.w) * 0.42,
  );
  let boxes = [b];
  if (other) boxes = [b, other].sort((a, b) => a.x - b.x);
  else if (
    b.x < chest.x &&
    b.x + b.w > chest.x &&
    b.w > b.h * 0.6 &&
    !/left|right|kiri|kanan/i.test(l.name)
  ) {
    const cut = sleeveGap(l, b);
    if (cut)
      boxes = [
        { ...b, w: cut - b.x },
        { ...b, x: cut, w: b.x + b.w - cut },
      ];
  }
  return boxes.map((box, i) => {
    const { x, y, w, h } = box;
    const side = boxes.length === 2 ? i * 2 - 1 : center(box) < chest.x ? -1 : 1;
    if (shoulderLine && (other || boxes.length === 1)) {
      const path = traceArm(l, box, {
        x: shoulderLine.x + side * shoulderLine.radius,
        y: shoulderLine.y,
      });
      if (path) return path;
    }
    const raised = y < chest.y - h * 0.12 && y + h > chest.y + h * 0.22;
    const joint = (u: number, v: number) => ({ x: u, y: y + h * v });
    if (raised) {
      return [
        joint(band(l, box, 0.29, 0.46, side), 0.37),
        joint(band(l, box, 0.76, 0.93), 0.83),
        joint(band(l, box, 0.18, 0.31), 0.25),
      ];
    }
    if (w > 1.45 * h) return [0.08, 0.5, 0.84].map((t) => joint(x + w * (side > 0 ? t : 1 - t), 0.5));
    return [0.08, 0.5, 0.82].map((t) => joint(band(l, box, t - 0.07, t + 0.07), t));
  });
}

export function localChains(l: Layer, chest: Point, shoulderLine: Point & { radius: number }): Point[][] {
  if (!articulated(l.role)) return [];
  const parts = l.parts?.length ? l.parts : [{ ...l.box, area: l.box.w * l.box.h }];
  if (l.role === 'arm') return arms(l, parts, chest, shoulderLine);
  // A rigid hat follows the head. Only narrow hanging pieces get a pendulum.
  return parts
    .filter((b) => !(b.area < parts[0].area * 0.025) && (l.role !== 'headwear' || b.h > b.w * 1.55))
    .slice(0, 8)
    .map((b) => {
      const start = l.role === 'headwear' ? 0.48 : l.role === 'necklace' ? 0.25 : 0.08;
      return [
        { x: center(b), y: b.y + b.h * start },
        { x: center(b), y: b.y + b.h * 0.97 },
      ];
    });
}

function segment(a: Point, b: Point, x: number, y: number) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / Math.max(1, dx * dx + dy * dy));
  return { t, d: Math.hypot(x - a.x - dx * t, y - a.y - dy * t) };
}

// Precompute normalized skin weights once per edit. A soft transition near
// touching sleeves prevents a tear where two arms share the same mesh.
export function localWeights(cfg: Binding, rest: Float32Array) {
  const arm = cfg.role === 'arm';
  if (!articulated(cfg.role) || !cfg.chains.length) return null;
  const stride = arm ? 3 : 1;
  const weights = new Float32Array((rest.length / 2) * stride * cfg.chains.length);
  for (let i = 0; i < rest.length; i += 2) {
    const x = rest[i],
      y = rest[i + 1],
      base = (i / 2) * stride * cfg.chains.length;
    let total = 0;
    for (const [j, [a, b, c]] of cfg.chains.entries()) {
      const k = base + j * stride,
        upper = segment(a, b, x, y);
      if (arm) {
        const lower = segment(b, c, x, y);
        const width = Math.max(3, Math.hypot(c.x - b.x, c.y - b.y) * 0.18);
        const weight = 1 / (1 + (Math.min(upper.d, lower.d) / width) ** 4);
        const forearm = ease(0.5 + (upper.d - lower.d) / (width * 2));
        const hand = ease((lower.t - 0.78) / 0.22);
        weights[k] = weight * (1 - forearm);
        weights[k + 1] = weight * forearm * (1 - hand);
        weights[k + 2] = weight * forearm * hand;
        total += weight;
      } else {
        const span = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        const radius = cfg.chains.length === 1 && cfg.role !== 'headwear' ? Infinity : span * 0.68;
        weights[k] = ease(upper.t / 0.48) * (1 - ease((upper.d / radius - 0.42) / 0.58));
        total += weights[k];
      }
    }
    if (total > 0 && (arm || total > 1))
      for (let j = 0; j < stride * cfg.chains.length; j++) weights[base + j] /= total;
  }
  return weights;
}

function rotate(p: Point, theta: number): Affine {
  const c = Math.cos(theta),
    s = Math.sin(theta);
  return [c, s, -s, c, p.x * (1 - c) + p.y * s, p.y * (1 - c) - p.x * s];
}

// Keep the pixels around a pinned upper arm on the parent bone. Use a soft
// edge so the forearm and nearby, independently rigged sleeve can still bend.
export function shoulderFreedom(cfg: Binding, rest: Float32Array) {
  const pinned = cfg.chains.filter((_, index) => cfg.pinnedShoulders?.[index]);
  if (cfg.role !== 'arm' || !pinned.length) return null;
  const freedom = new Float32Array(rest.length / 2).fill(1);
  for (const [shoulder, elbow] of pinned) {
    const width = Math.max(3, Math.hypot(elbow.x - shoulder.x, elbow.y - shoulder.y) * 0.18);
    for (let i = 0; i < freedom.length; i++) {
      const { d } = segment(shoulder, elbow, rest[i * 2], rest[i * 2 + 1]);
      freedom[i] = Math.min(freedom[i], ease((d / width - 0.5) / 0.75));
    }
  }
  return freedom;
}

// Analytic two-link IK in the original layer coordinate system. Project
// unreachable targets onto the reach annulus, retain the drawn elbow side,
// and cap relative rotations for a single, uncut sleeve texture.
export function solveArm([a, b, c]: Point[], target: Point, pinned = false) {
  const ux = b.x - a.x,
    uy = b.y - a.y,
    vx = c.x - b.x,
    vy = c.y - b.y;
  const upper = Math.hypot(ux, uy),
    lower = Math.hypot(vx, vy);
  if (Math.min(upper, lower) < 0.01) return { shoulder: 0, elbow: 0, path: [a, b, c] };
  const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
  const u = Math.atan2(uy, ux),
    v = Math.atan2(vy, vx);
  const dx = target.x - a.x,
    dy = target.y - a.y;
  const distance = Math.hypot(dx, dy);
  const radius = Math.min(upper + lower, Math.max(Math.abs(upper - lower), distance));
  const cos = (radius * radius - upper * upper - lower * lower) / (2 * upper * lower);
  const bend = (ux * vy - uy * vx < 0 ? -1 : 1) * Math.acos(Math.max(-1, Math.min(1, cos)));
  const direction = distance < 0.001 ? Math.atan2(c.y - a.y, c.x - a.x) : Math.atan2(dy, dx);
  const base = direction - Math.atan2(lower * Math.sin(bend), upper + lower * Math.cos(bend));
  const shoulder = pinned ? 0 : Math.max(-0.35, Math.min(0.35, wrap(base - u)));
  const joint = pinned
    ? b
    : { x: a.x + upper * Math.cos(u + shoulder), y: a.y + upper * Math.sin(u + shoulder) };
  const tx = target.x - joint.x,
    ty = target.y - joint.y;
  const angle = Math.hypot(tx, ty) < 0.001 ? 0 : wrap(Math.atan2(ty, tx) - v - shoulder);
  const elbow = Math.max(-0.52, Math.min(0.52, angle));
  const wrist = {
    x: joint.x + lower * Math.cos(v + shoulder + elbow),
    y: joint.y + lower * Math.sin(v + shoulder + elbow),
  };
  return { shoulder, elbow, path: [a, joint, wrist] };
}

// Closed-form damped response to periodic forcing. No history is required
// when seeking or rendering frames out of order.
export function localPose(cfg: Binding, p: number, o: Options) {
  const transforms = [];
  for (const [j, [a, b, c]] of cfg.chains.entries()) {
    const wave = (f: number, h: number, offset: number) => springResponse(p, o.duration, f, 0.72, h, offset);
    if (cfg.role === 'arm') {
      if (cfg.targets?.[j]) {
        const angles = solveArm(cfg.chains[j], cfg.targets[j], cfg.pinnedShoulders?.[j]);
        const upper = rotate(a, angles.shoulder);
        const fore = multiplyAffine(upper, rotate(b, angles.elbow));
        transforms.push(upper, fore, fore);
        continue;
      }
      const side = j % 2 ? 1 : -1;
      const shoulderAngle = cfg.pinnedShoulders?.[j]
        ? 0
        : o.arms * (0.025 * wave(1.6, 1, -0.3) + side * 0.012 * wave(1.2, 2, 0));
      const upper = rotate(a, shoulderAngle);
      const fore = multiplyAffine(
        upper,
        rotate(b, o.arms * (0.044 * wave(1.1, 1, -0.54) + side * 0.012 * wave(0.96, 2, -0.32))),
      );
      transforms.push(
        upper,
        fore,
        multiplyAffine(fore, rotate(c, o.arms * 0.062 * wave(0.78, 2, -0.58 + side * 0.2))),
      );
    } else if (accessory(cfg.role)) {
      const strength = accessoryStrength[cfg.role];
      const theta =
        o.accessories *
        strength *
        (o.bounce
          ? wave(0.95, 2, -0.3 * j) + 0.32 * wave(1.2, 4, -0.45 * j)
          : wave(0.85, 1, -0.2 * j) + 0.32 * o.wind * wave(0.68, 2, -0.5 * j));
      transforms.push(rotate(a, theta));
    }
  }
  return transforms;
}
