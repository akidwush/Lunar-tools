import { DOMParser, type Element } from '@xmldom/xmldom';
import colorString from 'color-string';
import {
  ID_PATTERN, MAX_SEGMENTS, SHAPES, contoursOf, length, numberList, shapePath, validTransform,
  type Contour,
} from './geometry.ts';

export const MAX_SVG_BYTES = 2 * 1024 ** 2;
const MAX_ELEMENTS = 12_000;
const MAX_LAYERS = 4_000;
const SVG_NS = 'http://www.w3.org/2000/svg';
const LOCAL = /^url\(\s*#([A-Za-z_][\w:.-]*)\s*\)$/;
const PAINT_PROPERTIES = new Set([
  'color', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'opacity', 'display', 'visibility', 'clip-path', 'clip-rule',
  'stop-color', 'stop-opacity', 'transform', 'vector-effect', 'mask', 'filter', 'stroke-dasharray',
  'paint-order', 'mix-blend-mode', 'marker', 'marker-start', 'marker-mid', 'marker-end',
]);
const INHERITED = [
  'color', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'visibility', 'clip-rule', 'marker', 'marker-start', 'marker-mid',
  'marker-end', 'stroke-dasharray', 'paint-order',
];
const META = new Set(['title', 'desc', 'metadata', 'style']);
const cssValueSafe = (value: string) => !/[\\@{}]/.test(value) && (!/url\s*\(/i.test(value) || LOCAL.test(value));

export type Style = Record<string, string>;
export type GradientSource = {
  kind: 'linear' | 'radial';
  attributes: Style;
  stops: { offset: number; color: string }[];
};
export type SourceShape = {
  kind: 'shape';
  key: number;
  label: string;
  transform: string;
  d: string;
  style: Style;
  geometry: Contour[];
};
export type SourceGroup = {
  kind: 'group';
  label: string;
  transform: string;
  opacity: number;
  clip?: { paths: Contour[]; evenOdd: boolean };
  children: SourceNode[];
};
export type SourceNode = SourceGroup | SourceShape;
export type Artwork = {
  sourceWidth: number;
  sourceHeight: number;
  viewBox: readonly [number, number, number, number];
  aspect: string;
  root: SourceGroup;
  layers: { key: number; label: string }[];
  gradients: Map<string, GradientSource>;
};

function declarations(input: string) {
  const style: Style = {};
  for (const entry of input.split(';')) {
    const colon = entry.indexOf(':');
    if (!entry.trim()) continue;
    if (colon < 0) throw Error('Deklarasi CSS SVG tidak valid.');
    const name = entry.slice(0, colon).trim().toLowerCase();
    const value = entry.slice(colon + 1).trim();
    if (name === 'filter' || name === 'mask' || PAINT_PROPERTIES.has(name)) {
      if (!cssValueSafe(value) || /!\s*important/i.test(value)) throw Error('CSS SVG memakai nilai yang belum didukung.');
      style[name] = value;
    } else if (!['shape-rendering', 'color-rendering', 'color-interpolation'].includes(name)) {
      throw Error(`Properti CSS SVG belum didukung: ${name}.`);
    }
  }
  return style;
}

type Selector = { specificity: number; matches: (element: Element) => boolean };
function selector(text: string): Selector {
  const match = /^(\*|[\w-]+)?((?:[.#][\w-]+)*)$/.exec(text);
  if (!match || !text) throw Error('SVG memakai selector CSS kompleks yang belum didukung.');
  const [, tag, suffix] = match;
  const parts = suffix.match(/[.#][\w-]+/g) ?? [];
  const ids = parts.filter((part) => part[0] === '#').map((part) => part.slice(1));
  const classes = parts.filter((part) => part[0] === '.').map((part) => part.slice(1));
  const hasTag = Boolean(tag && tag !== '*');
  return {
    specificity: ids.length * 10_000 + classes.length * 100 + Number(hasTag),
    matches: (element) => (!hasTag || element.localName === tag)
      && ids.every((id) => element.getAttribute('id') === id)
      && classes.every((name) => (element.getAttribute('class') ?? '').split(/\s+/).includes(name)),
  };
}

function styleRules(elements: Element[]) {
  const rules: { selector: Selector; style: Style }[] = [];
  for (const element of elements.filter((item) => item.localName === 'style')) {
    const css = (element.textContent ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    const rest = css.replace(/([^{}]+)\{([^{}]*)\}/g, (_match, selectors: string, block: string) => {
      const style = declarations(block);
      for (const entry of selectors.split(',')) rules.push({ selector: selector(entry.trim()), style });
      return '';
    });
    if (rest.trim() || rules.length > 250) throw Error('Stylesheet SVG tidak didukung atau terlalu besar.');
  }
  return rules.sort((a, b) => a.selector.specificity - b.selector.specificity);
}

export function fraction(raw: string | null | undefined, fallback = 1) {
  if (!raw?.trim()) return fallback;
  const value = raw.trim();
  const percent = value.endsWith('%');
  const amount = length(percent ? value.slice(0, -1) : value);
  return Math.max(0, Math.min(1, percent ? amount / 100 : amount));
}

export function paint(value: string, opacity: number, currentColor: string) {
  if (value === 'none') return undefined;
  const raw = value.toLowerCase() === 'currentcolor' ? currentColor : value;
  let rgb = colorString.get.rgb(raw);
  const hsl = colorString.get.hsl(raw);
  if (!rgb && hsl) {
    const [hue, sat, light, alpha] = hsl;
    const l = light / 100;
    const a = sat / 100 * Math.min(l, 1 - l);
    const channel = (n: number) => {
      const k = (n + hue / 30) % 12;
      return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    };
    rgb = [channel(0), channel(8), channel(4), alpha];
  }
  if (!Array.isArray(rgb) || rgb.length !== 4 || !rgb.every(Number.isFinite)) throw Error(`Warna SVG belum didukung: ${raw.slice(0, 48)}.`);
  const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return '#' + hex(rgb[3] * opacity * 255) + hex(rgb[0]) + hex(rgb[1]) + hex(rgb[2]);
}

export function paintReference(value: string) {
  return LOCAL.exec(value)?.[1];
}

export function parseArtwork(bytes: string, onValidated?: () => void): Artwork {
  if (!bytes.trim() || bytes.length > MAX_SVG_BYTES || /<!\s*(DOCTYPE|ENTITY)|<\?xml-stylesheet/i.test(bytes)) {
    throw Error('Pilih SVG yang valid hingga 2 MiB tanpa entitas atau stylesheet eksternal.');
  }
  const document = new DOMParser({
    onError: () => { throw Error('Struktur XML SVG tidak valid.'); },
  }).parseFromString(bytes, 'image/svg+xml');
  const root = document.documentElement;
  if (!root || root.localName !== 'svg' || (root.namespaceURI !== SVG_NS && root.namespaceURI != null)) {
    throw Error('File harus memiliki satu elemen SVG utama.');
  }

  const elements = Array.from(document.getElementsByTagName('*'));
  if (elements.length > MAX_ELEMENTS) throw Error('SVG memiliki terlalu banyak elemen.');
  const ids = new Map<string, Element>();
  for (const element of elements) {
    if (element.namespaceURI !== root.namespaceURI && element.localName !== 'metadata') {
      // RDF inside SVG metadata has no rendering effect.
      let parent = element.parentNode;
      while (parent && (parent.nodeType !== 1 || !('localName' in parent) || parent.localName !== 'metadata')) parent = parent.parentNode;
      if (!parent) throw Error('Namespace SVG tidak didukung.');
    }
    if (['script', 'foreignObject', 'image', 'iframe', 'object', 'embed'].includes(element.localName ?? '')) {
      throw Error('SVG memuat konten aktif atau gambar tertanam.');
    }
    for (const attr of Array.from(element.attributes)) {
      if (/^on/i.test(attr.localName ?? attr.name) || attr.name === 'xml:base' ||
          (attr.localName === 'href' && !(attr.value[0] === '#' && ID_PATTERN.test(attr.value.slice(1))))) {
        throw Error('SVG memuat skrip atau referensi eksternal.');
      }
    }
    const id = element.getAttribute('id');
    if (id && ID_PATTERN.test(id)) {
      if (ids.has(id)) throw Error(`ID SVG ganda: ${id}.`);
      ids.set(id, element);
    }
  }
  const rules = styleRules(elements);
  onValidated?.();
  const gradients = new Map<string, GradientSource>();
  function styled(element: Element, parent: Style): Style {
    const style: Style = {};
    for (const key of INHERITED) if (parent[key] !== undefined) style[key] = parent[key];
    for (const key of PAINT_PROPERTIES) {
      const value = element.getAttribute(key);
      if (value != null) style[key] = value.trim();
    }
    for (const rule of rules) if (rule.selector.matches(element)) Object.assign(style, rule.style);
    Object.assign(style, declarations(element.getAttribute('style') ?? ''));
    for (const key of Object.keys(style)) {
      if (!cssValueSafe(style[key])) throw Error('SVG memuat nilai CSS atau referensi yang tidak aman.');
      if (style[key] === 'inherit') {
        if (parent[key] === undefined) delete style[key];
        else style[key] = parent[key];
      }
    }
    return style;
  }

  for (const [id, element] of ids) {
    if (element.localName !== 'linearGradient' && element.localName !== 'radialGradient') continue;
    const attributes: Style = {};
    for (const attr of Array.from(element.attributes)) attributes[attr.localName ?? attr.name] = attr.value;
    const style = styled(element, {});
    const stops = elementsOf(element).flatMap((node) => {
      if (node.localName !== 'stop') return [];
      const stop = styled(node, style);
      return [{
        offset: fraction(node.getAttribute('offset'), 0),
        color: paint(stop['stop-color'] ?? 'black', fraction(stop['stop-opacity']), stop.color ?? 'black') ?? '#00000000',
      }];
    });
    gradients.set(id, { kind: element.localName === 'linearGradient' ? 'linear' : 'radial', attributes, stops });
  }
  const [x, y, vw, vh, extra] = numberList(root.getAttribute('viewBox') ?? '');
  const intrinsic = (key: string, fallback: number) => {
    const value = root.getAttribute(key);
    return value?.trim().endsWith('%') ? fallback : length(value, fallback);
  };
  const sourceWidth = intrinsic('width', vw ?? 300);
  const sourceHeight = intrinsic('height', vh ?? 150);
  const aspect = root.getAttribute('preserveAspectRatio')?.trim() || 'xMidYMid meet';
  if (!/^(none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?:\s+(?:meet|slice))?)$/.test(aspect)) {
    throw Error('Rasio tampilan SVG tidak valid.');
  }
  if (sourceWidth <= 0 || sourceHeight <= 0 || (root.hasAttribute('viewBox') &&
      (x === undefined || y === undefined || vw <= 0 || vh <= 0 || vh === undefined || extra !== undefined))) {
    throw Error('Ukuran kanvas SVG tidak valid.');
  }

  const layers: Artwork['layers'] = [];
  let segments = 0;
  function readContours(d: string, transform = '') {
    const result = contoursOf(d, transform);
    for (const contour of result) segments += contour.points.length;
    if (segments > MAX_SEGMENTS * 2) throw Error('SVG melebihi batas kompleksitas geometri.');
    return result;
  }
  function elementsOf(element: Element): Element[] {
    return Array.from(element.childNodes).filter((node): node is Element => node.nodeType === 1);
  }
  function checkEffects(style: Style) {
    for (const key of ['mask', 'filter', 'marker', 'marker-start', 'marker-mid', 'marker-end', 'stroke-dasharray']) {
      if (style[key] && style[key] !== 'none') throw Error(`Efek SVG belum didukung: ${key}.`);
    }
    if ((style['paint-order'] && style['paint-order'] !== 'normal') ||
        (style['mix-blend-mode'] && style['mix-blend-mode'] !== 'normal') ||
        (style['vector-effect'] && !['none', 'non-scaling-stroke'].includes(style['vector-effect']))) {
      throw Error('Urutan paint, blending, atau efek vektor SVG belum didukung.');
    }
  }
  function clip(style: Style, transform: string): SourceGroup['clip'] {
    const raw = style['clip-path'];
    if (!raw || raw === 'none') return;
    const id = paintReference(raw);
    const target = id ? ids.get(id) : undefined;
    if (target?.localName !== 'clipPath' || (target.hasAttribute('clipPathUnits') && target.getAttribute('clipPathUnits') !== 'userSpaceOnUse')) {
      throw Error('Gunakan clipPath lokal dalam satuan userSpaceOnUse.');
    }
    const children = elementsOf(target).filter((child) => !META.has(child.localName ?? ''));
    if (children.length !== 1 || !SHAPES.has(children[0].localName ?? '')) {
      throw Error('clipPath perlu satu bentuk vektor.');
    }
    const [shape] = children;
    const clipStyle = styled(target, {});
    const shapeStyle = styled(shape, clipStyle);
    const paths = readContours(shapePath(shape.localName ?? '', (key) => shape.getAttribute(key)),
      [transform, validTransform(clipStyle.transform ?? ''), validTransform(shapeStyle.transform ?? '')].join(' '));
    if (!paths.length) throw Error('clipPath SVG kosong.');
    return { paths, evenOdd: shapeStyle['clip-rule'] === 'evenodd' };
  }
  function visit(element: Element, parent: Style, inheritedTransform: string, depth: number): SourceNode[] {
    if (depth > 40 || layers.length >= MAX_LAYERS) throw Error('SVG memiliki terlalu banyak layer atau grup bertingkat.');
    const name = element.localName ?? '';
    if (META.has(name) || ['defs', 'linearGradient', 'radialGradient', 'clipPath', 'symbol'].includes(name)) return [];
    const style = styled(element, parent);
    if (style.display === 'none' || fraction(style.opacity) === 0) return [];
    checkEffects(style);
    const transform = [inheritedTransform, validTransform(style.transform ?? '')].filter(Boolean).join(' ');
    const label = (element.getAttribute('id') || element.getAttribute('aria-label') || name).slice(0, 80);
    const opacity = fraction(style.opacity);
    if (name === 'g' || name === 'use' || element === root) {
      if (name === 'use') {
        const id = (element.getAttribute('href') || element.getAttribute('xlink:href') || '').slice(1);
        const target = ids.get(id);
        if (!target || (!SHAPES.has(target.localName ?? '') && target.localName !== 'g')) {
          throw Error('Referensi <use> harus menunjuk bentuk atau grup SVG lokal.');
        }
        const translate = `translate(${length(element.getAttribute('x'))} ${length(element.getAttribute('y'))})`;
        return [{ kind: 'group', label, transform, opacity, clip: clip(style, transform),
          children: visit(target, style, `${transform} ${translate}`, depth + 1) }];
      }
      const children = elementsOf(element).flatMap((child) => visit(child, style, transform, depth + 1));
      return [{ kind: 'group', label, transform, opacity, clip: clip(style, transform), children }];
    }
    if (!SHAPES.has(name)) throw Error(`Elemen SVG belum didukung: <${name}>.`);
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return [];
    const d = shapePath(name, (key) => element.getAttribute(key));
    const geometry = readContours(d);
    if (!geometry.length) return [];
    const key = layers.length;
    const layer = { key, label: label === name ? `${name} ${key + 1}` : label };
    layers.push(layer);
    const shape: SourceShape = { kind: 'shape', ...layer, d, style, geometry, transform };
    return style['clip-path'] && style['clip-path'] !== 'none'
      ? [{ kind: 'group', label, transform, opacity: 1, clip: clip(style, transform), children: [shape] }]
      : [shape];
  }

  const [tree] = visit(root, {}, '', 0);
  if (!tree || tree.kind !== 'group' || !layers.length) throw Error('SVG tidak memiliki layer vektor yang terlihat.');
  return { sourceWidth, sourceHeight, viewBox: [x ?? 0, y ?? 0, vw ?? sourceWidth, vh ?? sourceHeight], aspect, root: tree, layers, gradients };
}
