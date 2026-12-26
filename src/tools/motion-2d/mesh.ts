import type { Affine, Binding, Bone, Box, Eye, Layer, Point, Rig } from './types.ts';
export type Mesh = ReturnType<typeof meshFor> & { lash?: Float32Array; headFalloff?: Float32Array };
import { fabricWeights } from './cloth.ts';
import { articulated, localWeights, shoulderFreedom } from './articulation.ts';
import { clamp, hair, smooth } from './rig.ts';

// Find the local alpha ridge on the upper lid. Fit in original canvas space,
// filtering a few adjacent columns so individual lashes do not move the seam.
export function lashContour({ box, alpha }: Layer, eye: Eye, rest: Float32Array) {
  const ridge = new Float32Array(rest.length / 2);
  for (let i = 0; i < rest.length; i += 2) {
    const u = clamp((rest[i] - eye.x) / eye.w, -0.5, 0.5);
    const baseline = eye.y + eye.h * eye.tilt * u;
    const expected = baseline - eye.h * (0.5 - 0.68 * u * u);
    const radius = Math.max(1.5, eye.w * 0.1);
    const x = clamp(rest[i] - box.x, eye.x - 0.5 * eye.w - box.x, eye.x + 0.5 * eye.w - box.x);
    let sum = 0,
      total = 0;
    for (let col = Math.max(0, Math.floor(x - radius)); col < Math.min(box.w, x + radius); col++) {
      for (let y = 0; y < box.h && y + box.y <= baseline; y++) {
        const a = alpha[y * box.w + col] / 255;
        if (!a) continue;
        const Y = box.y + y + 0.5;
        const w = (a * a) / (1 + ((Y - expected) / (0.25 * eye.h)) ** 2);
        sum += Y * w;
        total += w;
      }
    }
    ridge[i / 2] =
      total > 0.05 ? clamp(sum / total, expected - eye.h * 0.23, expected + eye.h * 0.23) : expected;
  }
  return ridge;
}

// Evaluate hanging locks at a shared height. Nearest-segment projection
// alone can switch branches at a bend, stretching a row of triangles.
// Non-vertical hand-edited paths still use closest-point projection.
function influences(chains: Point[][], x: number, y: number, scale: number, weights: number[]) {
  const start = weights.length;
  let total = 0;
  for (let index = 0; index < chains.length; index++) {
    const chain = chains[index];
    const hanging = chain.every((p, i) => !i || p.y > chain[i - 1].y);
    let best = Infinity,
      segment = 0,
      mix = 0;
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1],
        b = chain[i],
        dx = b.x - a.x,
        dy = b.y - a.y;
      if (hanging && y > b.y && i < chain.length - 1) continue;
      const t = clamp(
        hanging ? (y - a.y) / dy : ((x - a.x) * dx + (y - a.y) * dy) / Math.max(0.001, dx * dx + dy * dy),
      );
      const d = (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2;
      if (d < best) {
        best = d;
        segment = (i - 1) * 2;
        mix = t;
      }
      if (hanging) break;
    }
    const depth = (segment / 2 + mix) / (chain.length - 1);
    const weight = 1 / (best + scale * scale);
    total += weight;
    const pin = smooth(0, 0.35, depth) * weight;
    weights.push(index, segment, pin * (1 - mix), pin * mix);
  }
  for (let k = start; k < weights.length; k += 4) {
    weights[k + 2] /= total;
    weights[k + 3] /= total;
  }
}
// A soft zone around the jaw keeps raised hands in contact while allowing
// the sleeves and elbows below it to move independently.
function faceContact(face: Box, rest: Float32Array) {
  const contact = new Float32Array(rest.length / 2);
  for (let i = 0; i < rest.length; i += 2) {
    const x = Math.abs(rest[i] - face.x) / face.w;
    const y = Math.abs(rest[i + 1] - face.y) / face.h;
    contact[i / 2] = (1 - smooth(0.54, 0.85, x)) * (1 - smooth(0.35, 0.78, y));
  }
  return contact;
}
// Project onto a tilted spine locally. Fade lateral influence beyond the
// torso, so a wide coat cannot lift a hem or drag a planted foot.
function progress(a: Point, b: Point, x: number, y: number) {
  const dy = b.y - a.y;
  if (dy <= 0.001) return y >= b.y ? 1 : 0;
  const t = clamp((y - a.y) / dy);
  const slope = clamp((b.x - a.x) / dy, -0.6, 0.6);
  const lateral = (x - a.x - t * (b.x - a.x)) / dy;
  const bias = 0.18 * Math.tanh(lateral * slope * 2) * 4 * t * (1 - t);
  return smooth(0, 1, t + bias);
}

export function skinAt(bones: Bone[], x: number, y: number, out: number[]) {
  const [root, hip, chest, neck, head] = bones;
  // Partition the remaining weight at each joint. This keeps the partition
  // non-negative and unit-sum even if edited joints cross or coincide.
  const base = smooth(hip.y, hip.y + 0.64 * (root.y - hip.y), y);
  const pelvis = progress(chest, hip, x, y);
  const ribs = progress(neck, chest, x, y);
  const jaw = progress(head, neck, x, y);
  const upper = (1 - base) * (1 - pelvis),
    throat = upper * (1 - ribs);
  out.push(base, (1 - base) * pelvis, upper * ribs, throat * jaw, throat * (1 - jaw));
}

// Upper sleeves share the same skin as the torso at the shoulder, then
// fade to their own local chain before the elbow. Compute only on rig edits.
function shoulderBlend(chains: Point[][], x: number, y: number) {
  let join = 0;
  for (const [root, elbow] of chains) {
    const span = Math.max(1, Math.hypot(elbow.x - root.x, elbow.y - root.y));
    join = Math.max(join, 1 - smooth(0.16, 0.52, Math.hypot(x - root.x, y - root.y) / span));
  }
  return join;
}

export function meshFor(layer: Layer, cfg: Binding, box: Box, rig: Rig) {
  const b = layer.box,
    hairy = hair(cfg.role),
    skinned = cfg.bind === -1,
    sleeve = cfg.role === 'arm' && cfg.bind === 2 && cfg.chains.length;
  const spacing = Math.max(6, Math.max(rig.body.h, rig.body.w) / 48);
  const cap = rig.layers.length > 36 ? 16 : 26;
  const count = (size: number) => clamp(Math.ceil(size / spacing), 3, cap);
  const flexible = hairy || cfg.role === 'cloth' || skinned || (articulated(cfg.role) && cfg.chains.length);
  const nx = flexible ? count(box.w) : cfg.role === 'eye' || cfg.role === 'mouth' ? 12 : 1;
  const ny = flexible ? count(box.h) : 1;
  const dx = box.w / nx,
    dy = box.h / ny;
  const hinges = cfg.role === 'arm' ? cfg.chains.flat() : skinned ? rig.bones.slice(1, 4) : [];
  const radius = Math.max(Math.hypot(dx, dy), rig.face.w * 0.24);
  const cells = new Uint8Array(nx * ny);
  // 0 empty, 1 interior, 2 boundary. Include a texel halo for bilinear sampling.
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      let any = false,
        solid = true;
      const x0 = Math.max(0, Math.floor(box.x - b.x + i * dx) - 1),
        x1 = Math.min(b.w, Math.ceil(box.x - b.x + (i + 1) * dx) + 1);
      const y0 = Math.max(0, Math.floor(j * dy) - 1),
        y1 = Math.min(b.h, Math.ceil((j + 1) * dy) + 1);
      outer: for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const a = layer.alpha[y * b.w + x];
          if (a) any = true;
          if (a < 245) solid = false;
          if (any && !solid) break outer;
        }
      if (!any) continue;
      const nearJoint =
        solid &&
        hinges.some(
          (a) => (a.x - box.x - (i + 0.5) * dx) ** 2 + (a.y - box.y - (j + 0.5) * dy) ** 2 <= radius * radius,
        );
      cells[j * nx + i] = flexible && (!solid || nearJoint) && Math.min(dx, dy) >= 5 ? 2 : 1;
    }
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    weights: number[] = [],
    skin: number[] = [],
    join: number[] = [],
    used = new Map<number, number>();
  const vertex = (i: number, j: number) => {
    const key = j * (nx * 2 + 1) + i;
    const existing = used.get(key);
    if (existing !== undefined) return existing;
    const id = positions.length / 2,
      x = box.x + i * 0.5 * dx,
      y = box.y + j * 0.5 * dy;
    used.set(key, id);
    positions.push(x, y);
    uv.push((x - b.x) / b.w, (y - b.y) / b.h);
    if (hairy) influences(cfg.chains, x, y, Math.max(1, rig.face.w * 0.16, box.w * 0.13), weights);
    if (sleeve) join.push(shoulderBlend(cfg.chains, x, y));
    if (skinned || sleeve) skinAt(rig.bones, x, y, skin);
    return id;
  };
  // Match edge midpoints across subdivisions to avoid cracks and T-junctions.
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        fine = cells[k] === 2;
      if (!cells[k]) continue;
      const x = i * 2,
        y = j * 2,
        corners = [vertex(x, y)];
      if (fine || cells[k - nx] === 2) corners.push(vertex(x + 1, y));
      corners.push(vertex(x + 2, y));
      if (fine || (i + 1 < nx && cells[k + 1] === 2)) corners.push(vertex(x + 2, y + 1));
      corners.push(vertex(x + 2, y + 2));
      if (fine || cells[k + nx] === 2) corners.push(vertex(x + 1, y + 2));
      corners.push(vertex(x, y + 2));
      if (fine || (i && cells[k - 1] === 2)) corners.push(vertex(x, y + 1));
      if (corners.length === 4)
        indices.push(corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]);
      else {
        const center = vertex(x + 1, y + 1);
        corners.forEach((a, i) => indices.push(a, corners[(i + 1) % corners.length], center));
      }
    }
  const rest = Float32Array.from(positions);
  return {
    rest,
    pos: rest.slice(),
    // Store the animated body under the garment, before wind and sway.
    foundation: skinned && cfg.role === 'cloth' ? rest.slice() : null,
    fabric: cfg.role === 'cloth' ? fabricWeights(layer, cfg, rest) : null,
    local: localWeights(cfg, rest),
    shoulderFreedom: cfg.role === 'arm' ? shoulderFreedom(cfg, rest) : null,
    contact: cfg.role === 'arm' ? faceContact(rig.face, rest) : null,
    uv: Float32Array.from(uv),
    indices: Uint16Array.from(indices),
    weights: Float32Array.from(weights),
    skin: Float32Array.from(skin),
    join: sleeve ? Float32Array.from(join) : null,
  };
}
export function safeMesh({ indices, rest: r, pos: p }: Mesh) {
  for (let k = 0; k < indices.length; k += 3) {
    const a = indices[k] * 2,
      b = indices[k + 1] * 2,
      c = indices[k + 2] * 2;
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      u = p[c] - p[a],
      v = p[c + 1] - p[a + 1];
    const X = r[b] - r[a],
      Y = r[b + 1] - r[a + 1],
      U = r[c] - r[a],
      V = r[c + 1] - r[a + 1];
    if (
      !(x * v - y * u > 0.24 * (X * V - Y * U)) ||
      x * x + y * y > 1.96 * (X * X + Y * Y) ||
      u * u + v * v > 1.96 * (U * U + V * V) ||
      (x - u) ** 2 + (y - v) ** 2 > 1.96 * ((X - U) ** 2 + (Y - V) ** 2)
    )
      return false;
  }
  return true;
}
// The norm of the displacement gradient bounds the change in every
// edge, including diagonals. Blend continuously as strain approaches the
// limit. A binary halving step causes a visible pop when the limit is crossed.
export function constrain(mesh: Mesh, m: Affine, base = mesh.foundation) {
  const { pos: p, rest: r, indices } = mesh;
  // A hem reaching the strain limit must never pull the collar away
  // from the torso. Limit only the secondary displacement relative to
  // the animated skin. Reuse the same scratch buffer across frames.
  if (!base && !mesh.weights?.length && safeMesh(mesh)) return;
  let peak = 0;
  for (let k = 0; k < indices.length; k += 3) {
    const a = 2 * indices[k],
      b = 2 * indices[k + 1],
      c = 2 * indices[k + 2];
    const X = r[b] - r[a],
      Y = r[b + 1] - r[a + 1],
      U = r[c] - r[a],
      V = r[c + 1] - r[a + 1];
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      u = p[c] - p[a],
      v = p[c + 1] - p[a + 1];
    const inv = 1 / (X * V - Y * U);
    const xx = (x * V - u * Y) * inv,
      yx = (y * V - v * Y) * inv,
      xy = (u * X - x * U) * inv,
      yy = (v * X - y * U) * inv;
    let norm;
    if (base) {
      const dx = base[b] - base[a],
        dy = base[b + 1] - base[a + 1],
        du = base[c] - base[a],
        dv = base[c + 1] - base[a + 1];
      const bx = (dx * V - du * Y) * inv,
        by = (dy * V - dv * Y) * inv,
        bu = (du * X - dx * U) * inv,
        bv = (dv * X - dy * U) * inv;
      // Reserve part of the strain budget for the primary deformation.
      const room = Math.max(
        0.01,
        0.39 - Math.sqrt((bx - m[0]) ** 2 + (by - m[1]) ** 2 + (bu - m[2]) ** 2 + (bv - m[3]) ** 2),
      );
      norm = ((xx - bx) ** 2 + (yx - by) ** 2 + (xy - bu) ** 2 + (yy - bv) ** 2) * (0.39 / room) ** 2;
    } else norm = (xx - m[0]) ** 2 + (yx - m[1]) ** 2 + (xy - m[2]) ** 2 + (yy - m[3]) ** 2;
    peak = Math.max(peak, norm);
  }
  const strain = Math.sqrt(peak);
  if (strain <= 0.26) {
    if (base && !safeMesh(mesh)) constrain(mesh, m, null);
    return;
  }
  const gain = Number.isFinite(strain) ? (0.26 + 0.13 * Math.tanh((strain - 0.26) / 0.13)) / strain : 0;
  for (let k = 0; k < p.length; k += 2) {
    if (gain && mesh.shoulderFreedom?.[k / 2] === 0) continue;
    const x = base ? base[k] : m[0] * r[k] + m[2] * r[k + 1] + m[4],
      y = base ? base[k + 1] : m[1] * r[k] + m[3] * r[k + 1] + m[5];
    p[k] = gain ? x + gain * (p[k] - x) : x;
    p[k + 1] = gain ? y + gain * (p[k + 1] - y) : y;
  }
  // A fixed shoulder may prevent uniform relaxation. Fall back to the
  // rigid parent only when the relaxed triangles still violate the limits.
  if ((mesh.shoulderFreedom || base) && !safeMesh(mesh)) {
    if (base) return constrain(mesh, m, null);
    for (let i = 0; i < r.length; i += 2) {
      p[i] = m[0] * r[i] + m[2] * r[i + 1] + m[4];
      p[i + 1] = m[1] * r[i] + m[3] * r[i + 1] + m[5];
    }
  }
}
