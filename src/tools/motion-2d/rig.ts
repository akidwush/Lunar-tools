import type { Box, Component, Eye, Layer, Point, Project, Rig, Role } from './types.ts';
type Island = { l: number; r: number; t: number; b: number; area: number; parent?: Island };
type Span = { l: number; r: number; g: Island };
import { shoulderContact } from './anatomy.ts';
import { fabricDefaults } from './cloth.ts';
import { articulated, localChains } from './articulation.ts';
import { buildRig, detectJoints, union } from './core.ts';
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / Math.max(0.001, b - a));
  return t * t * (3 - 2 * t);
}
export const hair = (r: Role) => r === 'frontHair' || r === 'backHair';
export const brow = (l: Pick<Layer, 'name'>) => /brow|alis/i.test(l.name);
export function eyeKind(l: Layer) {
  if (/lash|lid|kelopak/i.test(l.name)) return 'lid';
  if (/iris|irides|瞳|pupil|highlight/i.test(l.name)) return 'iris';
  if (/white|sclera/i.test(l.name)) return 'white';
  return 'combined';
}

// Run-length connected components. A row overlaps the prior row by one
// pixel on either side (8-connectivity). Work in original canvas pixels.
export function components({ box: b, alpha }: Pick<Layer, 'box' | 'alpha'>): Component[] {
  let prev: Span[] = [];
  const groups: Island[] = [];
  function root(a: Island) {
    while (a.parent) a = a.parent;
    return a;
  }
  for (let y = 0; y < b.h; y++) {
    const row: Span[] = [];
    let k = 0;
    for (let x = 0; x < b.w;) {
      if (alpha[y * b.w + x] < 12) {
        x++;
        continue;
      }
      const l = x;
      while (x < b.w && alpha[y * b.w + x] >= 12) x++;
      let g: Island | null = null;
      while (k < prev.length && prev[k].r < l) k++;
      for (let j = k; j < prev.length && prev[j].l <= x; j++) {
        const other = root(prev[j].g);
        if (!g) g = other;
        else if (g !== other) {
          other.parent = g;
          g.l = Math.min(other.l, g.l);
          g.r = Math.max(other.r, g.r);
          g.t = Math.min(other.t, g.t);
          g.area += other.area;
        }
      }
      if (!g) {
        if (groups.length >= 16384) return [];
        groups.push((g = { l, r: x, t: y, b: y + 1, area: 0 }));
      }
      g.l = Math.min(g.l, l);
      g.r = Math.max(g.r, x);
      g.b = y + 1;
      g.area += x - l;
      row.push({ l, r: x, g });
    }
    prev = row;
  }
  return groups
    .filter((g) => !g.parent)
    .sort((a, b) => b.area - a.area)
    .slice(0, 64)
    .map((g) => ({ x: b.x + g.l, y: b.y + g.t, w: g.r - g.l, h: g.b - g.t, area: g.area }));
}
const cx = (b: Box) => b.x + b.w / 2,
  cy = (b: Box) => b.y + b.h / 2;
function candidates(l: Layer) {
  const parts = (l.parts ??= components(l));
  if (!parts.length) return [];
  const a = parts[0],
    b = parts.find(
      (p) =>
        p.area >= a.area * 0.09 &&
        Math.abs(cx(p) - cx(a)) > 0.55 * (a.w + p.w) &&
        Math.abs(cy(p) - cy(a)) < Math.abs(cx(p) - cx(a)) * 0.85,
    );
  return b ? [a, b] : [a];
}
// Fit a centerline from the two side bands of this eye only.
function eyeSlope(l: Layer, b: Box) {
  const bands = [0, 0],
    counts = [0, 0];
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      const i = x < b.w * 0.22 ? 0 : x >= b.w * 0.78 ? 1 : -1;
      if (i < 0) continue;
      const a = l.alpha[(b.y + y - l.box.y) * l.box.w + b.x + x - l.box.x];
      counts[i] += a;
      bands[i] += a * (y + 0.5);
    }
  if (!counts[0] || !counts[1]) return 0;
  return clamp((bands[1] / counts[1] - bands[0] / counts[0]) / (0.78 * b.h), -0.45, 0.45);
}
export function detectEyes(layers: Layer[]): Eye[] {
  const refs = layers
    .filter((l) => l.role === 'eye')
    .flatMap((l) =>
      candidates(l).map((b) => ({ b, l, rank: { white: 4, combined: 3, iris: 2, lid: 1 }[eyeKind(l)] })),
    )
    .sort((a, b) => b.rank - a.rank || b.b.area - a.b.area);
  const seeds: (Component & { tilt: number })[] = [];
  for (const { b, l } of refs) {
    if (seeds.every((a) => Math.abs(cx(a) - cx(b)) > 0.52 * (a.w + b.w)))
      seeds.push({ ...b, tilt: eyeSlope(l, b) });
    if (seeds.length === 2) break;
  }
  return seeds
    .sort((a, b) => cx(a) - cx(b))
    .map((b) => ({
      x: cx(b),
      y: cy(b),
      w: b.w,
      h: b.h,
      dx: 0,
      dy: 0,
      top: -0.5,
      bottom: 0.5,
      tilt: b.tilt,
      limitX: 0.12,
      limitY: 0.08,
      enabled: b.area >= 3 && b.w <= b.h * 6,
    }));
}
// Bind each original pixel once. Choose the sparsest column between two
// detected eyes, never the center of the face. Oblique/ambiguous art stays intact.
export function eyeParts(l: Layer, eyes: Eye[]): { box: Box; eye?: Eye }[] {
  const b = l.box;
  if (!eyes.length) return [{ box: b }];
  const nearest = (x: number) => eyes.reduce((a, e) => (Math.abs(x - e.x) < Math.abs(x - a.x) ? e : a));
  const single = [{ box: b, eye: nearest(cx(b)) }];
  if (eyes.length < 2 || b.x >= eyes[1].x - eyes[1].w * 0.5 || b.x + b.w <= eyes[0].x + eyes[0].w * 0.5)
    return single;
  const left = eyes[0],
    right = eyes[1],
    center = (left.x + right.x) / 2;
  let best = Infinity,
    cut = 0;
  for (let x = 1; x < b.w; x++) {
    const X = b.x + x;
    if (X < left.x + left.w * 0.22 || X > right.x - right.w * 0.22) continue;
    let cost = Math.abs(X - center) / (right.x - left.x);
    for (let y = 0; y < b.h; y++) cost += l.alpha[y * b.w + x];
    if (cost < best) {
      best = cost;
      cut = x;
    }
  }
  if (!cut || best >= 12) return [{ box: b }];
  return [
    { box: { ...b, w: cut }, eye: left },
    { box: { ...b, x: b.x + cut, w: b.w - cut }, eye: right },
  ];
}

// Trace alpha quantiles down broad connected masses, individual paths on
// disconnected locks. Pin the crown and adapt segment count to head scale.
export function strands(layer: Layer, face: Box): Point[][] {
  const parts = (layer.parts ??= components(layer)),
    b = layer.box,
    chains: Point[][] = [];
  for (const p of parts.filter((p) => p.area >= Math.max(4, parts[0].area * 0.035)).slice(0, 5)) {
    if (p.h < 4) continue;
    const count = clamp(Math.round(p.w / Math.max(1, face.w * 0.42)), 1, 4);
    const n = clamp(Math.ceil(3 + (p.h / face.h) * 1.5), 3, 9);
    const paths = Array.from({ length: count }, (): Point[] => []),
      ended = new Set();
    for (let i = 0; i <= n; i++) {
      const y = Math.round(p.y + (p.h - 1) * (0.12 + (0.88 * i) / n));
      const xs: number[] = [];
      for (let x = p.x; x < p.x + p.w; x++) if (layer.alpha[(y - b.y) * b.w + x - b.x] > 11) xs.push(x + 0.5);
      if (!xs.length) continue;
      paths.forEach((path, j) => {
        if (ended.has(j)) return;
        const last = path.at(-1);
        let x = xs[Math.floor((xs.length * (j + 0.5)) / count)];
        if (last) {
          if (last.y >= y + 0.5) return;
          const reach = Math.max((p.h / n) * 0.85, (p.w / count) * 0.52);
          const target = last.x + clamp((x - last.x) * 0.65, -reach, reach);
          x = xs.reduce((a, v) => (Math.abs(v - target) < Math.abs(a - target) ? v : a));
          if (Math.abs(x - last.x) > reach) {
            ended.add(j);
            return;
          }
        }
        path.push({ x, y: y + 0.5 });
      });
    }
    chains.push(...paths.filter((p) => p.length >= 3));
  }
  return chains.slice(0, 8);
}
export function autoRig(project: Project, overrides: (Role | undefined)[] = []): Rig {
  const layers = project.layers.map((l) => {
    const role = overrides[l.id] ?? l.role;
    if (hair(role) || role === 'eye' || role === 'cloth' || articulated(role)) l.parts ??= components(l);
    return { ...l, role };
  });
  // Hidden PSD alternatives must not displace visible landmarks. Retain
  // their bindings and source fingerprint so they can still be enabled.
  const visible = layers.filter((l) => l.visible !== false && l.opacity !== 0);
  const active = visible.length ? visible : layers;
  const body =
    union(active.filter((l) => l.role !== 'static' && !hair(l.role)).map((l) => l.box)) ||
    union(active.map((l) => l.box));
  if (!body) throw Error('Tidak ada layer untuk rig.');
  const eyes = detectEyes(active);
  const f = union(active.filter((l) => l.role === 'face').map((l) => l.box));
  const span = eyes.length === 2 ? eyes[1].x - eyes[0].x : body.h * 0.1;
  const face = f
    ? { x: cx(f), y: cy(f), w: f.w, h: f.h }
    : {
        x: eyes.length === 2 ? (eyes[0].x + eyes[1].x) / 2 : cx(body),
        y: eyes[0]?.y ?? body.y + body.h * 0.14,
        w: span * 2.2,
        h: span * 2.5,
      };
  const joints = detectJoints(body, face, active);
  const bones = buildRig(body, face, layers, joints);
  const torso = active.filter(
    (l) =>
      l.visible !== false &&
      l.alpha &&
      ['body', 'cloth'].includes(l.role) &&
      /body|torso|topwear|shirt|dada|tubuh|kemeja/i.test(l.name),
  );
  const shoulderLine = joints.shoulderLine || {
    x: bones[3].x,
    y: bones[3].y + Math.max((bones[2].y - bones[3].y) * 0.45, face.h * 0.13),
    radius: Math.min(body.w * 0.31, face.w * 0.72),
  };
  return {
    version: 1,
    evidence: joints.evidence,
    source: JSON.stringify([project.w, project.h, ...layers.map((l) => [l.name, l.box])]),
    bones,
    eyes,
    body,
    face,
    layers: layers.map((l) => {
      const attached =
        hair(l.role) || ['eye', 'face', 'mouth', 'headwear', 'ear', 'earring'].includes(l.role) || brow(l);
      const decoration = ['ribbon', 'ornament'].includes(l.role);
      const onHead =
        /hair|head|rambut|kepala|jepit/i.test(l.name) ||
        (!/chest|collar|dada|neck|bowtie/i.test(l.name) && l.box.y < bones[3].y);
      const bind =
        attached || (decoration && onHead)
          ? 4
          : decoration || l.role === 'arm' || l.role === 'necklace'
            ? 2
            : l.role === 'static'
              ? 0
              : -1;
      const chains = hair(l.role) ? strands(l, face) : localChains(l, bones[2], shoulderLine);
      let contact = true;
      if (l.role === 'arm')
        for (const chain of chains) {
          const hit = shoulderContact(l, torso, chain[0], Math.max(2, face.w * 0.16));
          if (hit) chain[0] = hit;
          else contact = false;
        }
      // A wrist near the jaw with the elbow below it suggests a resting hand.
      const followFace =
        l.role === 'arm' &&
        !!f &&
        chains.some(
          ([, elbow, wrist]) =>
            elbow.y > wrist.y + face.h * 0.25 &&
            Math.abs(wrist.x - face.x) < face.w * 0.66 &&
            Math.abs(wrist.y - face.y) < face.h * 0.59 &&
            l.box.y < face.y + face.h * 0.25,
        );
      return {
        id: l.id,
        role: l.role,
        visible: l.visible,
        pivot: { x: cx(l.box), y: l.box.y + l.box.h * (hair(l.role) ? 0.12 : 0.5) },
        influence: 1,
        bind,
        chains,
        followFace,
        ...(l.role === 'arm' ? { contact } : {}),
        ...(l.role === 'cloth' ? { fabric: fabricDefaults(l.name) } : {}),
      };
    }),
  };
}
