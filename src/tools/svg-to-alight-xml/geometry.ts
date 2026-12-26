import svgpath from 'svgpath';

export type Point = readonly [number, number];
export type Bounds = { left: number; top: number; right: number; bottom: number };
export type Contour = {
  d: string;
  bounds: Bounds;
  points: Point[];
  curved: boolean;
};

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi;
export const MAX_SEGMENTS = 100_000;
export const ID_PATTERN = /^[A-Za-z_][\w:.-]*$/;
export const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line']);

export function numberList(value: string) {
  const numbers = (value.match(NUMBER) ?? []).map(Number);
  if (value.replace(NUMBER, '').replace(/[\s,]/g, '') || numbers.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e7)) {
    throw new Error('Angka geometri SVG tidak valid atau terlalu besar.');
  }
  return numbers;
}

export function length(value: string | null, fallback = 0) {
  if (value == null || value.trim() === '') return fallback;
  const raw = value.trim().replace(/px$/i, '');
  const [n, extra] = numberList(raw);
  if (n == null || extra != null || /[\s,]/.test(raw)) throw new Error('Gunakan satuan px untuk geometri SVG.');
  return n;
}

export function pointAfter(point: Point, transform: string): Point {
  const path = svgpath(`M${point[0]},${point[1]}`).transform(transform);
  let result = point;
  path.iterate(([command, x, y]) => {
    if (command === 'M') result = [x, y];
  });
  return result;
}

export function validTransform(transform: string) {
  const functionNames = new Map([
    ['matrix', [6]], ['translate', [1, 2]], ['scale', [1, 2]], ['rotate', [1, 3]],
    ['skewX', [1]], ['skewY', [1]],
  ]);
  const rest = transform.replace(/([A-Za-z]+)\s*\(([^()]*)\)/g, (_match, name: string, args: string) => {
    if (!functionNames.get(name)?.includes(numberList(args).length)) {
      throw new Error('Transformasi SVG tidak valid.');
    }
    return '';
  });
  if (rest.replace(/[\s,]/g, '')) throw new Error('Transformasi SVG tidak valid.');
  return transform;
}

export function bounds(points: readonly Point[]): Bounds {
  const result = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.max(Math.abs(x), Math.abs(y)) > 1e7) {
      throw new Error('Transformasi menghasilkan koordinat di luar batas.');
    }
    result.left = Math.min(result.left, x);
    result.top = Math.min(result.top, y);
    result.right = Math.max(result.right, x);
    result.bottom = Math.max(result.bottom, y);
  }
  return result;
}

export function union(a: Bounds, b: Bounds): Bounds {
  return {
    left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom),
  };
}

export function overlaps(a: Bounds, b: Bounds) {
  return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

export function encloses(a: Bounds, b: Bounds) {
  return a.left <= b.left && b.right <= a.right && a.top <= b.top && b.bottom <= a.bottom;
}

const bezier = (a: number, b: number, c: number, d: number, t: number) =>
  (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;

export function contoursOf(d: string, transform = '') {
  const path = svgpath(d).abs().unshort().unarc().transform(transform).round(6);
  if ('err' in path && path.err) throw new Error('Data path SVG tidak valid.');
  const contours: Contour[] = [];
  let commands: string[] = [];
  let outline: Point[] = [];
  let controls: Point[] = [];
  let curved = false;
  let segmentCount = 0;
  function flush() {
    if (outline.length > 1) contours.push({ d: commands.join(' '), bounds: bounds(controls), points: outline, curved });
    commands = [];
    outline = [];
    controls = [];
    curved = false;
  }
  path.iterate((segment, _index, x, y) => {
    if (++segmentCount > MAX_SEGMENTS) throw new Error('Path SVG terlalu kompleks.');
    switch (segment[0]) {
      case 'M':
        flush();
        outline.push([segment[1], segment[2]]);
        controls.push(...outline);
        break;
      case 'L':
        outline.push([segment[1], segment[2]]);
        controls.push([segment[1], segment[2]]);
        break;
      case 'H':
        outline.push([segment[1], y]);
        controls.push([segment[1], y]);
        break;
      case 'V':
        outline.push([x, segment[1]]);
        controls.push([x, segment[1]]);
        break;
      case 'Q':
      case 'C': {
        curved = true;
        const [, a, b, c, d, e, f] = segment;
        const [endX, endY] = segment[0] === 'Q' ? [c, d] : [e ?? c, f ?? d];
        const [bx, by] = segment[0] === 'Q' ? [x + (a - x) * 2 / 3, y + (b - y) * 2 / 3] : [a, b];
        const [cx, cy] = segment[0] === 'Q' ? [endX + (a - endX) * 2 / 3, endY + (b - endY) * 2 / 3] : [c, d];
        controls.push([bx, by], [cx, cy], [endX, endY]);
        // Only used for compound contour containment. The exported path keeps its curves.
        for (let index = 1; index <= 24; index++) {
          const t = index / 24;
          outline.push([bezier(x, bx, cx, endX, t), bezier(y, by, cy, endY, t)]);
        }
        break;
      }
      default:
        break;
    }
    commands.push(segment[0].toUpperCase() + segment.slice(1).join(' '));
  });
  flush();
  return contours;
}

export function shapePath(name: string, get: (key: string) => string | null): string {
  const n = (key: string, fallback = 0) => length(get(key), fallback);
  switch (name) {
    case 'path':
      return get('d') ?? '';
    case 'rect': {
      const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')];
      if (w <= 0 || h <= 0) return '';
      const rx = Math.max(0, Math.min(w / 2, n('rx', n('ry'))));
      const ry = Math.max(0, Math.min(h / 2, n('ry', rx)));
      if (!rx || !ry) return `M${x},${y}h${w}v${h}h${-w}Z`;
      return `M${x + rx},${y}H${x + w - rx}a${rx},${ry} 0 0 1 ${rx},${ry}V${y + h - ry}a${rx},${ry} 0 0 1 ${-rx},${ry}H${x + rx}a${rx},${ry} 0 0 1 ${-rx},${-ry}V${y + ry}a${rx},${ry} 0 0 1 ${rx},${-ry}Z`;
    }
    case 'circle':
    case 'ellipse': {
      const [cx, cy] = [n('cx'), n('cy')];
      const [rx, ry] = name === 'circle' ? [n('r'), n('r')] : [n('rx'), n('ry')];
      if (rx <= 0 || ry <= 0) return '';
      return `M${cx - rx},${cy}a${rx},${ry} 0 1 0 ${rx * 2},0a${rx},${ry} 0 1 0 ${-rx * 2},0Z`;
    }
    case 'line':
      return `M${n('x1')},${n('y1')}L${n('x2')},${n('y2')}`;
    default: {
      const coords = numberList(get('points') ?? '');
      if (coords.length < 4 || coords.length % 2) throw new Error('Poin SVG tidak valid.');
      return `M${coords.join(' ')}${name === 'polygon' ? 'Z' : ''}`;
    }
  }
}

export function signedArea(points: readonly Point[]) {
  let sum = 0;
  for (let index = 0; index < points.length; index++) {
    const [x, y] = points[index];
    const [nextX, nextY] = points[(index + 1) % points.length];
    sum += x * nextY - y * nextX;
  }
  return sum / 2;
}

function contains(point: Point, polygon: readonly Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [x, y] = polygon[i];
    const [u, v] = polygon[j];
    if ((y > point[1]) !== (v > point[1]) && point[0] < (u - x) * (point[1] - y) / (v - y) + x) inside = !inside;
  }
  return inside;
}

function boundariesCross(a: readonly Point[], b: readonly Point[]) {
  const det = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 0; i < a.length; i++) {
    const [p, q] = [a[i], a[(i + 1) % a.length]];
    for (let j = 0; j < b.length; j++) {
      const [r, s] = [b[j], b[(j + 1) % b.length]];
      if (Math.max(p[0], q[0]) < Math.min(r[0], s[0]) || Math.max(r[0], s[0]) < Math.min(p[0], q[0]) ||
          Math.max(p[1], q[1]) < Math.min(r[1], s[1]) || Math.max(r[1], s[1]) < Math.min(p[1], q[1])) continue;
      if (det(p, q, r) * det(p, q, s) <= 0 && det(r, s, p) * det(r, s, q) <= 0) return true;
    }
  }
  return false;
}

export function topology(contours: Contour[], evenOdd: boolean, stroke: boolean, fill: boolean) {
  if (contours.length > 128) throw new Error('Terlalu banyak kontur dalam satu layer.');
  const winding = contours.map((entry) => Math.sign(signedArea(entry.points)));
  let work = 0;
  return contours.flatMap((contour, i) => {
    if (!fill || contours.length === 1) return [{ ...contour, exclude: false }];
    let outside = 0;
    for (let j = 0; j < contours.length; j++) {
      if (j === i || !overlaps(contour.bounds, contours[j].bounds)) continue;
      const other = contours[j];
      work += contour.points.length * other.points.length;
      if (work > 2_000_000 || boundariesCross(contour.points, other.points)) {
        throw new Error('Kontur berpotongan atau terlalu kompleks untuk XML Alight.');
      }
      if (encloses(other.bounds, contour.bounds) && contains(contour.points[0], other.points)) {
        outside += evenOdd ? 1 : winding[j];
      }
    }
    const inside = outside + (evenOdd ? 1 : winding[i]);
    const filledOutside = evenOdd ? outside % 2 !== 0 : outside !== 0;
    const filledInside = evenOdd ? inside % 2 !== 0 : inside !== 0;
    if (filledOutside === filledInside) {
      if (stroke) throw new Error('Kontur stroke bertumpuk tidak dapat diekspor dengan aman.');
      return [];
    }
    return [{ ...contour, exclude: filledOutside && !filledInside }];
  });
}
