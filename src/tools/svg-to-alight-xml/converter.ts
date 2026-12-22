import svgpath from 'svgpath';
import {
  contoursOf, length, overlaps, pointAfter, signedArea, topology, union, validTransform,
  type Bounds, type Contour, type Point,
} from './geometry.ts';
import { fraction, paint, paintReference, type Artwork, type GradientSource, type SourceNode, type SourceShape } from './source.ts';

import { MODES, type Options } from './options.ts';

type Gradient = {
  kind: GradientSource['kind'];
  start: Point;
  end: Point;
  from: string;
  to: string;
};
type Stroke = { color: string; width: number; join: 'miter' | 'round' | 'bevel' };
type Path = { d: string; exclude: boolean };
type Shape = {
  kind: 'shape';
  label: string;
  paths: Path[];
  fill?: string;
  stroke?: Stroke;
  gradient?: Gradient;
  opacity: number;
  bounds: Bounds;
  evenOdd?: boolean;
};
type Group = { kind: 'group'; label: string; children: Layer[]; opacity: number; clip?: Path[]; bounds: Bounds };
type Layer = Shape | Group;

const fmt = (n: number) => String(Number(n.toFixed(6)));
const xy = ([x, y]: Point) => `${fmt(x)},${fmt(y)}`;
const escape = (value: string) => value.replace(/[&<>"'\x00-\x1f\x7f]/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? '');
const opacityHex = (value: string, opacity: number) =>
  '#' + Math.round(parseInt(value.slice(1, 3), 16) * opacity).toString(16).padStart(2, '0') + value.slice(3);
const cssPaint = (argb: string) => '#' + argb.slice(3) + argb.slice(1, 3);

function checked(value: number, min: number, max: number, message: string) {
  if (!Number.isInteger(value) || value < min || value > max) throw Error(message);
}

function projection(art: Artwork, width: number, height: number) {
  const [x, y, w, h] = art.viewBox;
  const sx = width / w;
  const sy = height / h;
  if (art.aspect === 'none') return `scale(${sx} ${sy}) translate(${-x} ${-y})`;
  const scale = art.aspect.endsWith(' slice') ? Math.max(sx, sy) : Math.min(sx, sy);
  const dx = art.aspect.startsWith('xMin') ? 0 : (width - w * scale) * (art.aspect.startsWith('xMid') ? 0.5 : 1);
  const dy = art.aspect.includes('YMin') ? 0 : (height - h * scale) * (art.aspect.includes('YMid') ? 0.5 : 1);
  return `translate(${dx} ${dy}) scale(${scale}) translate(${-x} ${-y})`;
}

function boundsOf(items: { bounds: Bounds }[]) {
  return items.reduce((result, item) => union(result, item.bounds), items[0].bounds);
}

function paintedStroke(style: SourceShape['style'], transform: string): Stroke | undefined {
  const alpha = fraction(style['stroke-opacity']);
  const color = paint(style.stroke ?? 'none', alpha, style.color ?? 'black');
  const width = length(style['stroke-width'], 1);
  if (!color || color.startsWith('#00') || width <= 0) return;
  const origin = pointAfter([0, 0], transform);
  const x = pointAfter([1, 0], transform);
  const y = pointAfter([0, 1], transform);
  const u = [x[0] - origin[0], x[1] - origin[1]];
  const v = [y[0] - origin[0], y[1] - origin[1]];
  const scaleX = Math.hypot(...u);
  const scaleY = Math.hypot(...v);
  const noScale = style['vector-effect'] === 'non-scaling-stroke';
  if (!noScale && (Math.abs(scaleX - scaleY) > 1e-6 * Math.max(scaleX, scaleY) ||
      Math.abs(u[0] * v[0] + u[1] * v[1]) > 1e-6 * scaleX * scaleY)) {
    throw Error('Transformasi stroke tidak proporsional; ubah stroke menjadi path di SVG.');
  }
  const join = style['stroke-linejoin'] ?? 'miter';
  if (join !== 'miter' && join !== 'round' && join !== 'bevel') throw Error('Sambungan stroke SVG belum didukung.');
  if (style['stroke-linecap'] && style['stroke-linecap'] !== 'butt') {
    throw Error('Ujung stroke SVG belum didukung. Ubah stroke menjadi path.');
  }
  if (join === 'miter' && length(style['stroke-miterlimit'], 4) !== 4) throw Error('Batas miter stroke khusus belum didukung.');
  return { color, width: width * (noScale ? 1 : scaleX), join };
}

function resolveGradient(art: Artwork, id: string, seen: string[] = []): GradientSource {
  const entry = art.gradients.get(id);
  if (!entry || seen.includes(id) || seen.length > 12) throw Error('Referensi gradien SVG tidak valid.');
  if (!entry.attributes.href) return entry;
  const base = resolveGradient(art, entry.attributes.href.slice(1), [...seen, id]);
  return {
    kind: entry.kind, attributes: { ...base.attributes, ...entry.attributes },
    stops: entry.stops.length ? entry.stops : base.stops,
  };
}

function paintedGradient(art: Artwork, id: string, shape: SourceShape, transform: string, rendered: Bounds, alpha: number): Gradient {
  const { kind, attributes: a, stops } = resolveGradient(art, id);
  if (stops.length !== 2 || stops[0].offset >= stops[1].offset || (a.spreadMethod && a.spreadMethod !== 'pad')) {
    throw Error('Alight XML mendukung gradien dua stop dengan spread pad.');
  }
  const userSpace = a.gradientUnits === 'userSpaceOnUse';
  if (a.gradientUnits && !userSpace && a.gradientUnits !== 'objectBoundingBox') throw Error('Satuan gradien SVG tidak valid.');
  const { left, top, right, bottom } = boundsOf(shape.geometry);
  const objectW = right - left;
  const objectH = bottom - top;
  const frameW = rendered.right - rendered.left;
  const frameH = rendered.bottom - rendered.top;
  if (frameW <= 0 || frameH <= 0) throw Error('Gradien memerlukan bentuk dengan luas positif.');
  const [viewX, viewY, viewW, viewH] = art.viewBox;
  function coord(raw: string | undefined, fallback: string, axis: 'x' | 'y' | 'r') {
    const value = (raw ?? fallback).trim();
    if (!value.endsWith('%')) return length(value);
    const ratio = length(value.slice(0, -1)) / 100;
    if (!userSpace) return ratio;
    if (axis === 'r') return ratio * Math.hypot(viewW, viewH) / Math.SQRT2;
    return axis === 'x' ? viewX + ratio * viewW : viewY + ratio * viewH;
  }
  const gradientTransform = [transform,
    userSpace ? '' : `translate(${left} ${top}) scale(${objectW} ${objectH})`,
    validTransform(a.gradientTransform ?? ''),
  ].join(' ');
  let start: Point;
  let end: Point;
  if (kind === 'linear') {
    const p: Point = [coord(a.x1, '0%', 'x'), coord(a.y1, '0%', 'y')];
    const q: Point = [coord(a.x2, '100%', 'x'), coord(a.y2, '0%', 'y')];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const origin = pointAfter(p, gradientTransform);
    const parallel = pointAfter(q, gradientTransform);
    const perpendicular = pointAfter([p[0] - dy, p[1] + dx], gradientTransform);
    const [px, py] = [perpendicular[0] - origin[0], perpendicular[1] - origin[1]];
    const squared = px * px + py * py;
    if (!squared) throw Error('Gradien SVG memiliki panjang nol.');
    const factor = ((parallel[0] - origin[0]) * py - (parallel[1] - origin[1]) * px) / squared;
    const endpoint = (offset: number): Point => [origin[0] + py * factor * offset, origin[1] - px * factor * offset];
    [start, end] = [endpoint(stops[0].offset), endpoint(stops[1].offset)];
  } else {
    const cx = coord(a.cx, '50%', 'x');
    const cy = coord(a.cy, '50%', 'y');
    const radius = coord(a.r, '50%', 'r');
    if (radius <= 0 || coord(a.fx ?? a.cx, '50%', 'x') !== cx || coord(a.fy ?? a.cy, '50%', 'y') !== cy ||
        (a.fr && coord(a.fr, '0%', 'r') !== 0) || stops[0].offset !== 0) {
      throw Error('Gradien radial Alight memerlukan titik fokus di tengah dan stop awal 0%.');
    }
    start = pointAfter([cx, cy], gradientTransform);
    end = pointAfter([cx + radius * stops[1].offset, cy], gradientTransform);
    const vertical = pointAfter([cx, cy + radius * stops[1].offset], gradientTransform);
    const u = [(end[0] - start[0]) / frameW, (end[1] - start[1]) / frameH];
    const v = [(vertical[0] - start[0]) / frameW, (vertical[1] - start[1]) / frameH];
    if (Math.abs(Math.hypot(...u) - Math.hypot(...v)) > 1e-5 || Math.abs(u[0] * v[0] + u[1] * v[1]) > 1e-5) {
      throw Error('Transformasi gradien radial tidak dapat dipertahankan.');
    }
  }
  const normalize = ([x, y]: Point): Point => [(x - rendered.left) / frameW, (y - rendered.top) / frameH];
  return { kind, start: normalize(start), end: normalize(end), from: opacityHex(stops[0].color, alpha), to: opacityHex(stops[1].color, alpha) };
}

function pathOutput(contours: Contour[], evenOdd: boolean, stroke: boolean, fill: boolean): Path[] {
  return topology(contours, evenOdd, stroke, fill).map(({ d, exclude }) => ({
    d: !stroke && fill && !d.endsWith('Z') ? d + ' Z' : d, exclude,
  }));
}

function groupColors(children: Layer[]) {
  const output: Layer[] = [];
  let created = 0;
  const groups = new Map<string, { group: Group; index: number }>();
  for (const layer of children) {
    // Combining opaque solid shapes inside this parent never changes their alpha.
    if (layer.kind !== 'shape' || !layer.fill?.startsWith('#ff') || layer.opacity !== 1 || layer.stroke || layer.gradient) {
      output.push(layer);
      continue;
    }
    const previous = groups.get(layer.fill);
    if (previous && output.length - previous.index <= 64 &&
        !output.slice(previous.index + 1).some((item) => overlaps(item.bounds, layer.bounds))) {
      previous.group.children.push(layer);
      previous.group.bounds = union(previous.group.bounds, layer.bounds);
    } else {
      const group: Group = { kind: 'group', label: 'Color ' + layer.fill.slice(3).toUpperCase(),
        children: [layer], bounds: layer.bounds, opacity: 1 };
      groups.set(layer.fill, { group, index: output.length });
      output.push(group);
      created++;
    }
  }
  return { layers: output, created };
}

function writers(options: Options) {
  let id = 310000000;
  let previewId = 0;
  const defs: string[] = [];
  const { width, height, fps, duration } = options;
  const center = `${fmt(width / 2)},${fmt(height / 2)},0`;
  const scene = (nested: boolean, content: string) =>
    `<scene title="${nested ? '' : escape(options.title.trim().slice(0, 80) || 'SVG Import')}" width="${width}" height="${height}" exportWidth="${width}" exportHeight="${height}" bgcolor="#00000000" totalTime="${duration}" fps="${fps}" modifiedTime="${nested ? 0 : Date.now()}" precompose="dynamicResolution" amver="1028425" ffver="106" am="com.alightcreative.motion/5.0.273.1028425" amplatform="android" retime="${nested ? 'off' : 'freeze'}" retimeAdaptFPS="false">\n${content}\n</scene>`;

  function layerXml(layer: Layer, mask = false): string {
    const attributes = `id="${++id}" label="${escape(layer.label)}" startTime="0" endTime="${duration}" mediaFillMode="fill"`;
    const transform = `<transform><location value="${center}" />${layer.opacity < 1 ? `<opacity value="${fmt(layer.opacity)}" />` : ''}</transform>`;
    if (layer.kind === 'group') {
      const children = layer.children.map((child) => layerXml(child));
      if (layer.clip) children.push(layerXml({
        kind: 'shape', label: 'Clip', paths: layer.clip, fill: '#ffffffff', opacity: 1, bounds: layer.bounds,
      }, true));
      return `<embedScene ${attributes} fillType="intrinsic" outTime="${duration}">${transform}<fillColor value="#ff000000" />\n${scene(true, children.join('\n'))}\n</embedScene>`;
    }
    const { fill, gradient, stroke, paths } = layer;
    const color = gradient?.from ?? fill ?? stroke?.color ?? '#00000000';
    const gradientXml = gradient ? `<gradient type="${gradient.kind}" startColor="${gradient.from}" endColor="${gradient.to}" start="${xy(gradient.start)}" end="${xy(gradient.end)}" />` : '';
    const strokeXml = stroke ? `<path-stroke direction="centered" join="${stroke.join}" end-size="1.500000"><color value="${stroke.color}" /><size value="${fmt(stroke.width)}" /></path-stroke>` : '';
    const pathXml = paths.length === 1 && !paths[0].exclude
      ? `<path d="${paths[0].d}" />`
      : `<path>${paths.map((path) => `<contour${path.exclude ? ' exclude="true"' : ''} d="${path.d}" />`).join('')}</path>`;
    return `<shape ${attributes} fillType="${gradient ? 'gradient' : fill ? 'color' : 'none'}"${mask ? ' blending="mask"' : ''}>${transform}<fillColor value="${color}" />${gradientXml}${strokeXml}${pathXml}</shape>`;
  }

  function preview(layer: Layer): string {
    if (layer.kind === 'group') {
      const clipId = layer.clip ? `c${++previewId}` : undefined;
      if (layer.clip) defs.push(`<clipPath id="${clipId}"><path clip-rule="evenodd" d="${layer.clip.map((path) => path.d).join(' ')}" /></clipPath>`);
      return `<g opacity="${fmt(layer.opacity)}"${clipId ? ` clip-path="url(#${clipId})"` : ''}>${layer.children.map(preview).join('')}</g>`;
    }
    const { fill, gradient, stroke, paths, opacity } = layer;
    let fillValue = fill ? cssPaint(fill) : 'none';
    if (gradient) {
      const gid = `g${++previewId}`;
      const [x1, y1] = gradient.start.map(fmt);
      const [x2, y2] = gradient.end.map(fmt);
      const stops = `<stop offset="0" stop-color="${cssPaint(gradient.from)}"/><stop offset="1" stop-color="${cssPaint(gradient.to)}"/>`;
      defs.push(gradient.kind === 'linear'
        ? `<linearGradient id="${gid}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops}</linearGradient>`
        : `<radialGradient id="${gid}" cx="${x1}" cy="${y1}" r="${fmt(Math.hypot(gradient.start[0] - gradient.end[0], gradient.start[1] - gradient.end[1]))}">${stops}</radialGradient>`);
      fillValue = `url(#${gid})`;
    }
    const strokeAttributes = stroke ? ` stroke="${cssPaint(stroke.color)}" stroke-width="${fmt(stroke.width)}" stroke-linejoin="${stroke.join}"` : '';
    return `<path d="${paths.map((path) => path.d).join(' ')}" fill="${fillValue}" fill-rule="${paths.length > 1 || layer.evenOdd ? 'evenodd' : 'nonzero'}" opacity="${fmt(opacity)}"${strokeAttributes} />`;
  }

  return {
    xml: (root: Layer[]) => `<?xml version='1.0' encoding='UTF-8' ?>\n${scene(false, root.map((layer) => layerXml(layer)).join('\n'))}\n`,
    svg: (root: Layer[]) => {
      const content = root.map(preview).join('');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-width / 2} ${-height / 2} ${width} ${height}"><defs>${defs.join('')}</defs>${content}</svg>`;
    },
  };
}

export function defaultOptions(art: Artwork, title: string): Options {
  const fit = Math.min(1, 4096 / Math.max(art.sourceWidth, art.sourceHeight));
  return {
    title, width: Math.max(1, Math.round(art.sourceWidth * fit)), height: Math.max(1, Math.round(art.sourceHeight * fit)),
    fps: 30, duration: 2000, mode: 'maximum-fidelity', nested: true, patchPercent: 0.01,
    layers: art.layers.map((layer) => ({ ...layer, enabled: true })),
  };
}

export function convert(art: Artwork, options: Options) {
  const { width, height, fps, duration, mode, patchPercent, nested } = options;
  checked(width, 1, 4096, 'Lebar kanvas harus 1–4096 px.');
  checked(height, 1, 4096, 'Tinggi kanvas harus 1–4096 px.');
  checked(fps, 1, 240, 'FPS harus 1–240.');
  checked(duration, 100, 600_000, 'Durasi harus 100–600.000 ms.');
  if (!Object.hasOwn(MODES, mode) || !Number.isFinite(patchPercent) || patchPercent < 0 || patchPercent > 0.25) throw Error('Mode atau ambang patch tidak valid.');
  const selected = new Map(options.layers.filter((entry) => entry.enabled).map((entry) => [entry.key, entry.label]));
  const project = `translate(${-width / 2} ${-height / 2}) ${projection(art, width, height)}`;
  const cleanupArea = width * height * patchPercent / 100;
  let removed = 0;
  let count = 0;
  let colorLayers = 0;

  function build(node: SourceNode): Layer[] {
    if (node.kind === 'group') {
      const children = node.children.flatMap(build);
      if (!children.length) return [];
      if (!nested && !node.clip && node.opacity === 1) return children;
      const clips = node.clip?.paths.map((path) => ({ ...path, d: svgpath(path.d).transform(project).round(6).toString() }));
      const mask = node.clip && clips ? pathOutput(clips, node.clip.evenOdd, false, true) : undefined;
      if (node === art.root && !mask && node.opacity === 1) return children;
      return [{ kind: 'group', label: node.label, children, opacity: node.opacity, clip: mask, bounds: boundsOf(children) }];
    }
    const label = selected.get(node.key);
    if (label === undefined) return [];
    const transform = `${project} ${node.transform}`;
    let contours = contoursOf(node.d, transform);
    if (!contours.length) return [];
    const style = node.style;
    const opacity = fraction(style.opacity);
    const raw = style.fill ?? 'black';
    const reference = paintReference(raw);
    const alpha = fraction(style['fill-opacity']);
    const fill = reference ? undefined : paint(raw, alpha, style.color ?? 'black');
    const stroke = paintedStroke(style, transform);
    if (!reference && (!fill || fill.startsWith('#00')) && !stroke) return [];
    if (mode === 'small-patch-cleanup' && fill && !stroke) {
      const original = contours;
      contours = original.filter((path) => {
        const { left, top, right, bottom } = path.bounds;
        const boxArea = (right - left) * (bottom - top);
        const area = Math.abs(signedArea(path.points));
        const isolated = original.every((other) => other === path || !overlaps(other.bounds, path.bounds));
        if (cleanupArea > 0 && area > 0 && boxArea <= cleanupArea && isolated) {
          removed++;
          return false;
        }
        return true;
      });
      if (!contours.length) return [];
    }
    const bounds = boundsOf(contours);
    const gradient = reference ? paintedGradient(art, reference, node, transform, bounds, alpha) : undefined;
    const evenOdd = style['fill-rule'] === 'evenodd';
    const paths = pathOutput(contours, evenOdd, Boolean(stroke), Boolean(fill || gradient));
    if (!paths.length) return [];
    if (stroke) {
      const margin = stroke.width * (stroke.join === 'miter' ? 2 : 0.5);
      bounds.left -= margin;
      bounds.right += margin;
      bounds.top -= margin;
      bounds.bottom += margin;
    }
    count++;
    return [{ kind: 'shape', label: label.trim().slice(0, 80) || node.label, paths, fill, stroke, gradient, opacity, bounds, evenOdd }];
  }

  function grouped(layers: Layer[]): Layer[] {
    const children = layers.map((layer) => layer.kind === 'group'
      ? { ...layer, children: grouped(layer.children) }
      : layer);
    const result = groupColors(children);
    colorLayers += result.created;
    return result.layers;
  }
  const artwork = build(art.root);
  const layers = mode === 'color-groups' ? grouped(artwork) : artwork;
  if (!layers.length) throw Error('Tidak ada layer yang dapat diekspor. Periksa pilihan layer dan ambang patch.');
  const write = writers(options);
  const xml = write.xml(layers);
  const svg = write.svg(layers);
  if (xml.length + svg.length > 16 * 1024 ** 2) throw Error('Hasil terlalu besar. Kurangi jumlah layer.');
  return { xml, svg, shapes: count, removed, colorLayers };
}
