type Point = { k: number; w: number; r: number; g: number; b: number };
type Progress = ((value: number) => void) | undefined;
export type Settings = Partial<
  Record<'noise' | 'smooth' | 'edge' | 'regions' | 'artifacts' | 'antialias' | 'colors', number>
>;
const MAX_PIXELS = 8_000_000,
  MAX_SIDE = 4096;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function dimensions(w: number, h: number) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > MAX_SIDE ||
    h > MAX_SIDE ||
    w * h > MAX_PIXELS
  )
    throw Error('IMAGE_DIMENSIONS');
}
const dist = (a: number, b: number, c: number, x: number, y: number, z: number) =>
  Math.max(Math.abs(a - x), Math.abs(b - y), Math.abs(c - z));
function filter(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  noise: number,
  smooth: number,
  edge: number,
  progress: Progress,
) {
  const out = new Uint8ClampedArray(src),
    neighbors = [];
  const threshold = 8 + noise * 48,
    range = 6 + (1 - edge) * 58;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4,
        a = src[p + 3];
      if (a === 0) continue;
      const r = src[p],
        g = src[p + 1],
        b = src[p + 2];
      let sr = 0,
        sg = 0,
        sb = 0,
        n = 0,
        compatible = 0;
      neighbors.length = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
          const q = ((y + dy) * w + x + dx) * 4;
          if (Math.abs(src[q + 3] - a) > 8 || src[q + 3] === 0) continue;
          const d = dist(r, g, b, src[q], src[q + 1], src[q + 2]);
          if (d <= threshold) compatible++;
          if (d <= range) {
            const weight = (1 - d / (range + 1)) * (dx && dy ? 0.7 : 1);
            sr += src[q] * weight;
            sg += src[q + 1] * weight;
            sb += src[q + 2] * weight;
            n += weight;
          }
          neighbors.push(q);
        }
      // A solitary outlier may be replaced only by a strongly coherent surrounding ring.
      // Any similar neighbor protects small lines and corners.
      let rr = r,
        gg = g,
        bb = b;
      if (noise > 0 && compatible === 0 && neighbors.length >= 7) {
        let best = 0,
          br = 0,
          bg = 0,
          bb2 = 0;
        for (const q of neighbors) {
          let count = 0,
            tr = 0,
            tg = 0,
            tb = 0;
          for (const k of neighbors)
            if (dist(src[q], src[q + 1], src[q + 2], src[k], src[k + 1], src[k + 2]) <= threshold) {
              count++;
              tr += src[k];
              tg += src[k + 1];
              tb += src[k + 2];
            }
          if (count > best) {
            best = count;
            br = tr / count;
            bg = tg / count;
            bb2 = tb / count;
          }
        }
        const contrast = dist(r, g, b, br, bg, bb2);
        if (best >= neighbors.length - 1 && contrast > threshold && contrast <= 64 + (1 - edge) * 382) {
          const mix = noise;
          rr = r + (br - r) * mix;
          gg = g + (bg - g) * mix;
          bb = b + (bb2 - b) * mix;
        }
      }
      if (smooth > 0 && n > 0) {
        const mix = (smooth * n) / (n + 2);
        rr += (sr / n - rr) * mix;
        gg += (sg / n - gg) * mix;
        bb += (sb / n - bb) * mix;
      }
      out[p] = rr;
      out[p + 1] = gg;
      out[p + 2] = bb;
    }
    if (y % 64 === 0) progress?.(Math.round((60 * y) / h));
  }
  return out;
}
function cleanRegions(src: Uint8ClampedArray, w: number, h: number, strength: number, progress: Progress) {
  // Conservative 8-connected color regions. Large regions and thin features
  // are never replaced. Only enclosed, compact, weak-contrast specks qualify.
  const out = new Uint8ClampedArray(src),
    n = w * h,
    seen = new Uint8Array(n),
    queue = new Int32Array(n);
  const maxArea = Math.max(2, Math.round(2 + strength * 10)),
    tolerance = 8 + strength * 8,
    limit = 20 + strength * 44;
  let changed = 0;
  for (let seed = 0; seed < n; seed++) {
    if (seen[seed]) continue;
    seen[seed] = 1;
    const start = seed * 4,
      alpha = src[start + 3];
    if (alpha !== 255) continue;
    let head = 0,
      tail = 1,
      minX = w,
      minY = h,
      maxX = -1,
      maxY = -1;
    queue[0] = seed;
    const sr = src[start],
      sg = src[start + 1],
      sb = src[start + 2];
    while (head < tail) {
      const i = queue[head++],
        x = i % w,
        y = (i / w) | 0;
      if (tail <= maxArea) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
          const j = i + dy * w + dx,
            p = j * 4;
          if (seen[j] || src[p + 3] !== 255 || dist(sr, sg, sb, src[p], src[p + 1], src[p + 2]) > tolerance)
            continue;
          seen[j] = 1;
          queue[tail++] = j;
        }
    }
    if (tail > maxArea || minX === 0 || minY === 0 || maxX === w - 1 || maxY === h - 1) continue;
    const bw = maxX - minX + 1,
      bh = maxY - minY + 1;
    // Long/narrow strokes, sparse shapes and connected corners are protected.
    if (
      tail > 1 &&
      (bw === 1 || bh === 1 || Math.max(bw, bh) > Math.min(bw, bh) * 2 || tail / (bw * bh) < 0.65)
    )
      continue;
    const members = new Set(queue.subarray(0, tail)),
      ring = new Set<number>();
    let safe = true;
    for (const i of members)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const j = i + dy * w + dx;
          if (members.has(j)) continue;
          if (src[j * 4 + 3] !== 255) safe = false;
          ring.add(j);
        }
    if (!safe || ring.size < 7) continue;
    let r = 0,
      g = 0,
      b = 0,
      loR = 255,
      loG = 255,
      loB = 255,
      hiR = 0,
      hiG = 0,
      hiB = 0;
    for (const j of ring) {
      const p = j * 4,
        x = src[p],
        y = src[p + 1],
        z = src[p + 2];
      r += x;
      g += y;
      b += z;
      loR = Math.min(loR, x);
      loG = Math.min(loG, y);
      loB = Math.min(loB, z);
      hiR = Math.max(hiR, x);
      hiG = Math.max(hiG, y);
      hiB = Math.max(hiB, z);
    }
    if (Math.max(hiR - loR, hiG - loG, hiB - loB) > tolerance) continue;
    r /= ring.size;
    g /= ring.size;
    b /= ring.size;
    const contrast = dist(sr, sg, sb, r, g, b);
    if (contrast <= tolerance || contrast > limit) continue;
    // Blending is monotonic; alpha is never modified. In strong mode the
    // entire eligible patch is replaced by its coherent surrounding color.
    for (const i of members) {
      const p = i * 4;
      out[p] = src[p] + (r - src[p]) * strength;
      out[p + 1] = src[p + 1] + (g - src[p + 1]) * strength;
      out[p + 2] = src[p + 2] + (b - src[p + 2]) * strength;
      changed++;
    }
    if (seed % 65536 === 0) progress?.(Math.round((25 * seed) / n));
  }
  progress?.(25);
  return { pixels: out, changed };
}
function guidedSmooth(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  strength: number,
  edge: number,
  progress: Progress,
) {
  // Two scales, guided by the pre-smoothing image. Separable sampling is
  // restricted to alpha-compatible pixels and cannot jump over strong edges.
  const range = 9 + (1 - edge) * 48 + strength * 12;
  let current = src;
  for (let pass = 0; pass < 2; pass++) {
    const out = new Uint8ClampedArray(current),
      radius = pass + 1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4,
          a = src[p + 3];
        if (!a) continue;
        const r = src[p],
          g = src[p + 1],
          b = src[p + 2];
        let rr = current[p] * 2,
          gg = current[p + 1] * 2,
          bb = current[p + 2] * 2,
          total = 2;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const xx = x + dx * radius,
              yy = y + dy * radius;
            if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue;
            const q = (yy * w + xx) * 4,
              mid = ((y + dy) * w + x + dx) * 4;
            if (src[q + 3] !== a || src[mid + 3] !== a) continue;
            const d = Math.max(
              dist(r, g, b, src[q], src[q + 1], src[q + 2]),
              dist(r, g, b, src[mid], src[mid + 1], src[mid + 2]),
            );
            if (d >= range) continue;
            const weight = (1 - d / range) ** 2 * (dx && dy ? 0.7 : 1);
            rr += current[q] * weight;
            gg += current[q + 1] * weight;
            bb += current[q + 2] * weight;
            total += weight;
          }
        const mix = strength * (pass === 0 ? 0.75 : 0.5);
        out[p] = current[p] + (rr / total - current[p]) * mix;
        out[p + 1] = current[p + 1] + (gg / total - current[p + 1]) * mix;
        out[p + 2] = current[p + 2] + (bb / total - current[p + 2]) * mix;
      }
      if (y % 64 === 0) progress?.(45 + Math.round(10 * (pass + y / h)));
    }
    current = out;
  }
  return current;
}
function blockEvidence(src: Uint8ClampedArray, p: number, step: number) {
  const l = p - 4 * step,
    r = p + 4 * step,
    ll = l - 4 * step;
  // p is the first pixel on the right/bottom. Compare two samples on each side.
  const left = p - 4 * step,
    right = p,
    left2 = ll,
    right2 = r;
  if (src[left + 3] !== 255 || src[right + 3] !== 255 || src[left2 + 3] !== 255 || src[right2 + 3] !== 255)
    return 0;
  const d = (a: number, b: number) => dist(src[a], src[a + 1], src[a + 2], src[b], src[b + 1], src[b + 2]);
  const jump = d(left, right),
    local = Math.max(d(left, left2), d(right, right2));
  return jump >= 3 && jump <= 36 && local <= 10 && jump > local * 1.6 + 2 ? jump - local : 0;
}
function detectBlockGrid(src: Uint8ClampedArray, w: number, h: number, vertical: boolean) {
  const length = vertical ? w : h,
    cross = vertical ? h : w,
    step = vertical ? 1 : w;
  if (length < 32 || cross < 16) return null;
  const scores = new Float64Array(8),
    counts = new Uint32Array(8),
    lines = new Uint32Array(8);
  // All phases are compared; EXIF rotation and cropped grids need not start at zero.
  const stride = Math.max(1, Math.floor(cross / 192));
  for (let k = 2; k < length - 1; k++) {
    let sum = 0,
      hits = 0,
      samples = 0;
    for (let j = 0; j < cross; j += stride) {
      const p = (vertical ? j * w + k : k * w + j) * 4,
        e = blockEvidence(src, p, step);
      sum += e;
      samples++;
      if (e) hits++;
    }
    const phase = k & 7;
    scores[phase] += sum;
    counts[phase] += samples;
    if (hits >= Math.max(3, Math.ceil(samples * 0.15))) lines[phase]++;
  }
  const means = Array.from(scores, (x, i) => x / Math.max(1, counts[i]));
  const phase = means.indexOf(Math.max(...means)),
    best = means[phase];
  const others = means.filter((_, i) => i !== phase).sort((a, b) => a - b),
    baseline = others[3],
    runner = others[6];
  if (lines[phase] < 3 || best < 0.7 || best < baseline * 2.4 + 0.3 || best < runner * 1.35 + 0.15)
    return null;
  return { phase, confidence: Math.min(1, (best - baseline) / (best + 0.01)), lines: lines[phase] };
}
function deblock(src: Uint8ClampedArray, w: number, h: number, strength: number, progress: Progress) {
  const grids = [detectBlockGrid(src, w, h, true), detectBlockGrid(src, w, h, false)];
  let out = new Uint8ClampedArray(src),
    changed = 0;
  for (let axis = 0; axis < 2; axis++) {
    const grid = grids[axis];
    if (!grid) continue;
    const vertical = axis === 0,
      length = vertical ? w : h,
      cross = vertical ? h : w,
      step = vertical ? 1 : w;
    const input = out;
    out = new Uint8ClampedArray(input);
    for (let k = 2; k < length - 1; k++) {
      if ((k & 7) !== grid.phase) continue;
      for (let j = 0; j < cross; j++) {
        const p = (vertical ? j * w + k : k * w + j) * 4;
        if (!blockEvidence(input, p, step)) continue;
        const l = p - step * 4,
          ll = l - step * 4,
          r = p + step * 4;
        // Suppress only excess step above the local slope; balanced shifts
        // preserve local brightness and never cross alpha boundaries.
        let touched = false;
        for (let c = 0; c < 3; c++) {
          const jump = input[p + c] - input[l + c];
          const slope = (input[l + c] - input[ll + c] + input[r + c] - input[p + c]) / 2;
          const excess = jump - slope;
          if (Math.abs(jump) < 3 || Math.abs(excess) > 36 || jump * excess <= 0) continue;
          const delta =
            Math.sign(excess) * Math.min(Math.abs(excess) * 0.36, Math.abs(jump) * 0.42, 10) * strength;
          out[l + c] = input[l + c] + delta;
          out[p + c] = input[p + c] - delta;
          out[ll + c] = input[ll + c] + delta * 0.35;
          out[r + c] = input[r + c] - delta * 0.35;
          if (out[l + c] !== input[l + c] || out[p + c] !== input[p + c]) touched = true;
        }
        if (touched) changed++;
      }
    }
  }
  progress?.(12);
  return { pixels: out, changed, grids: grids.map((g) => (g ? g.phase : null)) };
}
function repairChroma(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  strength: number,
  edge: number,
  progress: Progress,
) {
  // Original luma remains the guide; do not borrow color across alpha/strong luminance boundaries.
  const out = new Uint8ClampedArray(src),
    lum = (p: number) => 0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2];
  const limit = 12 + (1 - edge) * 24,
    climit = 24 + (1 - edge) * 48;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (src[p + 3] !== 255) continue;
      const Y = lum(p),
        cb = src[p + 2] - Y,
        cr = src[p] - Y;
      let b = cb * 2,
        r = cr * 2,
        n = 2;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          if ((!dx && !dy) || dx * dx + dy * dy > 5 || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h)
            continue;
          const q = ((y + dy) * w + x + dx) * 4;
          if (src[q + 3] !== 255) continue;
          const mid = ((y + Math.sign(dy)) * w + x + Math.sign(dx)) * 4;
          if (src[mid + 3] !== 255) continue;
          const Q = lum(q),
            M = lum(mid),
            d = Math.max(Math.abs(Q - Y), Math.abs(M - Y));
          if (d >= limit) continue;
          const Cb = src[q + 2] - Q,
            Cr = src[q] - Q,
            cd = Math.max(Math.abs(Cb - cb), Math.abs(Cr - cr));
          if (cd >= climit) continue;
          const weight = ((1 - d / limit) * (1 - cd / climit)) / (1 + 0.2 * (dx * dx + dy * dy));
          b += Cb * weight;
          r += Cr * weight;
          n += weight;
        }
      const dr = (r / n - cr) * strength,
        db = (b / n - cb) * strength,
        dg = -(0.299 * dr + 0.114 * db) / 0.587;
      out[p] = src[p] + dr;
      out[p + 1] = src[p + 1] + dg;
      out[p + 2] = src[p + 2] + db;
    }
    if (y % 64 === 0) progress?.(12 + Math.round((6 * y) / h));
  }
  progress?.(18);
  return out;
}
function diagonalAA(src: Uint8ClampedArray, w: number, h: number, strength: number, progress: Progress) {
  const out = new Uint8ClampedArray(src);
  let changed = 0;
  const close = (p: number, q: number, t = 8) =>
    src[p + 3] === 255 &&
    src[q + 3] === 255 &&
    Math.max(
      Math.abs(src[p] - src[q]),
      Math.abs(src[p + 1] - src[q + 1]),
      Math.abs(src[p + 2] - src[q + 2]),
    ) <= t;
  function corner(x: number, y: number, dx: number, dy: number) {
    const p = (y * w + x) * 4,
      sx = dx * 4,
      sy = dy * w * 4,
      a = p + sx,
      b = p + sy,
      c = p + sx + sy;
    if (src[p + 3] !== 255 || !close(a, b) || !close(a, c) || close(p, a, 47)) return false;
    if (!close(p, p - sx) || !close(p, p - sy) || !close(p, p - sx - sy)) return false;
    return close(p, p + sx - sy) && close(p, p - sx + sy);
  }
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const p = (y * w + x) * 4;
      if (src[p + 3] !== 255) continue;
      // A valid stair corner must repeat along its tangent on both sides.
      // This rejects a solitary corner, narrow diagonal strokes and alpha edges.
      let hit = false;
      for (let dx = -1; dx <= 1 && !hit; dx += 2)
        for (let dy = -1; dy <= 1 && !hit; dy += 2) {
          if (!corner(x, y, dx, dy) || !corner(x + dx, y - dy, dx, dy) || !corner(x - dx, y + dy, dx, dy))
            continue;
          const a = p + dx * 4,
            b = p + dy * w * 4,
            mix = strength * 0.125;
          for (let c = 0; c < 3; c++)
            out[p + c] = src[p + c] + ((src[a + c] + src[b + c]) / 2 - src[p + c]) * mix;
          changed++;
          hit = true;
        }
    }
    if (y % 64 === 0) progress?.(65 + Math.round((15 * y) / h));
  }
  progress?.(80);
  return { pixels: out, changed };
}
function segment(src: Uint8ClampedArray, colors: number, progress: Progress) {
  // Weighted median-cut on a fixed 5-bit RGB histogram. Palette centroids
  // are computed from original 8-bit samples, not grid centers.
  const size = 32768,
    count = new Float64Array(size),
    sumR = new Float64Array(size),
    sumG = new Float64Array(size),
    sumB = new Float64Array(size);
  const key = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  for (let p = 0; p < src.length; p += 4) {
    const weight = src[p + 3];
    if (!weight) continue;
    const k = key(src[p], src[p + 1], src[p + 2]);
    count[k] += weight;
    sumR[k] += src[p] * weight;
    sumG[k] += src[p + 1] * weight;
    sumB[k] += src[p + 2] * weight;
  }
  const points = [];
  for (let k = 0; k < size; k++)
    if (count[k])
      points.push({ k, w: count[k], r: sumR[k] / count[k], g: sumG[k] / count[k], b: sumB[k] / count[k] });
  if (!points.length) return { pixels: src, palette: [] };
  function box(rows: Point[]) {
    let low = [255, 255, 255],
      high = [0, 0, 0],
      weight = 0;
    for (const p of rows) {
      const v = [p.r, p.g, p.b];
      for (let j = 0; j < 3; j++) {
        low[j] = Math.min(low[j], v[j]);
        high[j] = Math.max(high[j], v[j]);
      }
      weight += p.w;
    }
    const ranges = high.map((v, j) => v - low[j]);
    const axis = ranges.indexOf(Math.max(...ranges));
    return { rows, weight, axis, score: rows.length > 1 ? ranges[axis] * Math.sqrt(weight) : 0 };
  }
  const boxes = [box(points)],
    keys = ['r', 'g', 'b'] as const;
  while (boxes.length < colors) {
    let i = 0;
    for (let j = 1; j < boxes.length; j++) if (boxes[j].score > boxes[i].score) i = j;
    const current = boxes[i];
    if (!current.score) break;
    const axis = keys[current.axis];
    current.rows.sort((a, b) => a[axis] - b[axis] || a.k - b.k);
    let cut = 1,
      total = 0;
    for (let j = 0; j < current.rows.length - 1; j++) {
      total += current.rows[j].w;
      cut = j + 1;
      if (total >= current.weight / 2) break;
    }
    boxes.splice(i, 1, box(current.rows.slice(0, cut)), box(current.rows.slice(cut)));
  }
  const palette = boxes.map((b) =>
    keys.map((c) => Math.round(b.rows.reduce((s, p) => s + p[c] * p.w, 0) / b.weight)),
  );
  const mapping = new Uint8Array(size);
  for (const p of points) {
    let best = Infinity,
      idx = 0;
    for (let i = 0; i < palette.length; i++) {
      const c = palette[i],
        d = (p.r - c[0]) ** 2 + (p.g - c[1]) ** 2 + (p.b - c[2]) ** 2;
      if (d < best) {
        best = d;
        idx = i;
      }
    }
    mapping[p.k] = idx;
  }
  for (let p = 0; p < src.length; p += 4) {
    if (!src[p + 3]) continue;
    const c = palette[mapping[key(src[p], src[p + 1], src[p + 2])]];
    src[p] = c[0];
    src[p + 1] = c[1];
    src[p + 2] = c[2];
    if (p % 262144 === 0) progress?.(60 + Math.round((39 * p) / src.length));
  }
  return { pixels: src, palette };
}
function processPixels(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  opts: Settings = {},
  progress?: Progress,
) {
  dimensions(w, h);
  if (!(src instanceof Uint8ClampedArray) || src.length !== w * h * 4) throw Error('IMAGE_BUFFER');
  const num = (v: number | undefined, f: number) => (Number.isFinite(Number(v)) ? clamp(Number(v), 0, 1) : f);
  const noise = num(opts.noise, 0.65),
    smooth = num(opts.smooth, 0.35),
    edge = num(opts.edge, 0.85);
  const colors =
    Number.isInteger(opts.colors) && opts.colors !== undefined && opts.colors >= 2
      ? clamp(opts.colors, 2, 64)
      : 0;
  const regionStrength = num(opts.regions, 0);
  const artifactStrength = num(opts.artifacts, 0);
  const block = artifactStrength
    ? deblock(src, w, h, artifactStrength, progress)
    : { pixels: src, changed: 0, grids: [null, null] };
  const chroma = artifactStrength
    ? repairChroma(block.pixels, w, h, artifactStrength * 0.85, edge, progress)
    : block.pixels;
  const cleaned = regionStrength
    ? cleanRegions(chroma, w, h, regionStrength, (v) => progress?.(18 + Math.round(v * 0.28)))
    : { pixels: chroma, changed: 0 };
  let out: Uint8ClampedArray = noise
    ? filter(cleaned.pixels, w, h, noise, 0, edge, (v) => progress?.(25 + Math.round(v / 3)))
    : new Uint8ClampedArray(cleaned.pixels);
  if (smooth) out = guidedSmooth(out, w, h, smooth, edge, progress);
  const aaStrength = num(opts.antialias, 0);
  // Strict palette mode intentionally excludes blended edge colors.
  const coverage =
    aaStrength && !colors ? diagonalAA(out, w, h, aaStrength, progress) : { pixels: out, changed: 0 };
  const result = colors
    ? segment(coverage.pixels, colors, (v) => progress?.(80 + Math.round(((v - 60) * 19) / 39)))
    : { pixels: coverage.pixels, palette: [] };

  progress?.(100);
  return {
    ...result,
    edgePixels: coverage.changed,
    regionPixels: cleaned.changed,
    blockBoundaries: block.changed,
    blockGrid: block.grids,
  };
}
export { dimensions, processPixels };
