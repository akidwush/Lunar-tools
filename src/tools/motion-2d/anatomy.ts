import type { Box, Layer, Point } from './types.ts';
// Sample contiguous opaque runs in document coordinates. Use the median across
// neighbouring rows so isolated highlights and detached sleeves cannot pull the spine.
function section(layers: Layer[], y: number, axis: number, radius: number, width: number) {
  const rows = [];
  for (let row = Math.round(y) - radius; row <= Math.round(y) + radius; row++) {
    let best;
    for (const { box: b, alpha } of layers) {
      if (!alpha || row < b.y || row >= b.y + b.h) continue;
      const offset = (row - b.y) * b.w;
      let start = -1;
      for (let i = 0; i <= b.w; i++) {
        if (i < b.w && alpha[offset + i] >= 48) {
          if (start < 0) start = i;
        } else if (start >= 0) {
          const w = i - start,
            x = b.x + (i + start) / 2;
          start = -1;
          const distance = Math.abs(axis - x);
          if (w < Math.max(2, width * 0.09) || distance > Math.min(width * 0.8, w * 0.5 + width * 0.18))
            continue;
          const score = distance - 0.16 * Math.min(w, width);
          if (!best || score < best.score) best = { x, w, score };
        }
      }
    }
    if (best) rows.push(best);
  }
  if (rows.length <= radius) return null;
  rows.sort((a, b) => a.x - b.x);
  const mid = rows[rows.length >> 1];
  return rows.filter((r) => Math.abs(r.x - mid.x) < width * 0.15).length > radius ? mid : null;
}

export function fitSpine(body: Box, face: Box, layers: Layer[], guess: { neck: number; chest: number; hip: number; x: number }) {
  const visible = layers.filter((l) => l.visible !== false && l.role !== 'static' && l.alpha);
  const named = (re: RegExp) => visible.filter((l) => re.test(l.name));
  const neck = named(/neck|leher/i),
    upper = named(/topwear|torso|shirt|jacket|dada|kemeja|jaket/i),
    lower = named(/bottomwear|skirt|hips|pinggul|rok\b/i),
    trunk = named(/body|tubuh|torso/i);
  const width = Math.max(2, face.w),
    r = Math.max(1, Math.round(face.h * 0.04));
  const n = section(neck.length ? neck : trunk, guess.neck, face.x, r, width);
  const x = n?.x ?? guess.x;
  // Estimate rib cage height from neck-to-waist span, not jacket hem length.
  const target = guess.neck + 0.43 * (guess.hip - guess.neck);
  const chest = upper.length && lower.length && target > guess.neck + body.h * 0.005 ? target : guess.chest;
  const c = section(upper.length ? upper : trunk, chest, x, r, width);
  const h = section(lower.length ? lower : trunk, guess.hip, c?.x ?? x, r, width);
  const shoulderY = guess.neck + (chest - guess.neck) * 0.46;
  const shoulders = section(upper.length ? upper : trunk, shoulderY, x, r, width);
  const line =
    shoulders && shoulders.w >= width * 0.75 && shoulders.w <= width * 2.6
      ? { x: shoulders.x, y: shoulderY, radius: Math.min(body.w * 0.31, shoulders.w * 0.43) }
      : null;
  return {
    ...guess,
    x,
    chest: c ? chest : guess.chest,
    chestX: c?.x ?? x,
    hipX: h?.x ?? c?.x ?? x,
    shoulderLine: line,
    evidence: { neck: !!n, chest: !!c, hips: !!h, shoulders: !!line },
  };
}

// Refine a traced attachment only inside the shoulder neighbourhood.
// A hand crossing the waist must not be considered a shoulder contact.
export function shoulderContact(arm: Layer, torso: Layer[], point: Point, radius: number) {
  const opaque = (l: Layer, x: number, y: number) => {
    const { box: b } = l;
    return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h && l.alpha[(y - b.y) * b.w + x - b.x] >= 48;
  };
  const step = Math.max(1, Math.ceil(radius / 12));
  let sx = 0,
    sy = 0,
    total = 0;
  for (let y = Math.ceil(point.y - radius); y <= point.y + radius; y += step)
    for (let x = Math.ceil(point.x - radius); x <= point.x + radius; x += step) {
      const weight = 1 - ((x - point.x) ** 2 + (y - point.y) ** 2) / (radius * radius);
      if (weight <= 0 || !opaque(arm, x, y) || !torso.some((l) => opaque(l, x, y))) continue;
      sx += weight * x;
      sy += weight * y;
      total += weight;
    }
  if (total < 3) return null;
  const x = sx / total,
    y = sy / total;
  return opaque(arm, Math.round(x), Math.round(y)) &&
    torso.some((l) => opaque(l, Math.round(x), Math.round(y)))
    ? { x, y }
    : null;
}
