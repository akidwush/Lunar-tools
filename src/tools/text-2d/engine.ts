import { layerColor, type TextColors } from './colors.ts';
import { layerStarts, type Timing } from './timing.ts';
import { motions, randomOffsets, type Key, type Motion } from './presets.ts';

export { motions } from './presets.ts';

export const FONT_NAME = 'NotoSans-Regular.ttf';
export const MAX_TEXT = 240;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const fixed = (number: number) => number.toFixed(6);
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[char]!);
export type Settings = Timing & TextColors & {
  motion: keyof typeof motions;
  unit: 'character' | 'word';
  duration: number;
  spacing: number;
  extend: boolean;
};
export const initialSettings: Settings = {
  motion: 'blurUp', unit: 'character', duration: 2000, stagger: 80, spacing: 60, extend: true, color: '#faf7ff',
  timing: 'fixed', spread: 0, randomness: 0, seed: 1,
  colorMode: 'single', palette: 0, repeatEvery: 2,
};

type Unit = { word: string; value: string; color: string; x: number; y: number; start: number; end: number };
type Plan = { units: Unit[]; duration: number; fontSize: number };
export function planText(text: string, settings: Settings): Plan {
  const input = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').trim();
  if (input.length > MAX_TEXT) throw Error('Teks terlalu panjang.');
  const lines = input.split(/\r?\n/u);
  if (lines.length > 8) throw Error('Gunakan paling banyak 8 baris.');

  const units = lines.flatMap((line, index) => {
    const y = (index - (lines.length - 1) / 2) * 80;
    const tokens = settings.unit === 'word' ? line.match(/\S+/gu) ?? [] :
      Array.from(graphemes.segment(line), ({ segment }) => segment);
    const gap = settings.unit === 'word' ? settings.spacing : 0;
    const widths = tokens.map((token) => {
      if (settings.unit === 'word') return Math.max(settings.spacing * 1.2, token.length * settings.spacing * 0.72);
      return /\s/u.test(token) ? settings.spacing * 0.55 : settings.spacing;
    });
    const width = widths.reduce((sum, value) => sum + value, 0) + Math.max(0, tokens.length - 1) * gap;
    // Keep each centered line inside the same 1080 square that is exported.
    const fit = width > 960 ? 960 / width : 1;
    let left = -width / 2, word = 0;
    return tokens.flatMap((value, token) => {
      const x = (left + widths[token] / 2) * fit;
      left += widths[token] + gap;
      if (!/\S/u.test(value)) {
        word++;
        return [];
      }
      return [{ word: index + ':' + (settings.unit === 'word' ? token : word), value, x, y, fit }];
    });
  });
  const starts = layerStarts(units.length, settings);
  const duration = Math.max(1000, settings.duration + Math.max(0, ...starts));
  const fontSize = Math.min(48, settings.spacing * 0.76) * Math.min(1, ...units.map(({ fit }) => fit));
  return {
    duration, fontSize,
    units: units.map(({ word, value, x, y }, index) => {
      const start = starts[index];
      return { word, value, color: layerColor(settings, index, units.length), x, y, start, end: settings.extend ? duration : start + settings.duration };
    }),
  };
}

type Position = readonly [number, number];

function keys<T>(frames: readonly Key<T>[], timeScale: number, format: (value: T) => string) {
  return frames.map(({ at, value, easing }) =>
    `<kf t="${fixed(at * timeScale)}" v="${format(value)}"${easing ? ` e="${easing}"` : ''}/>`).join('');
}

function motionTracks(motion: Motion, index: number, duration: number) {
  const still: Key<Position> = { at: 0, value: [0, 0] };
  if (!motion.random) return { location: motion.location ?? [still], opacity: motion.opacity };
  const offset = randomOffsets[index % randomOffsets.length];
  const location: Key<Position>[] = [
    { at: 0, value: offset.start },
    { at: .114820, value: offset.elbowIn, easing: 'cubicBezier 0.42 0.0 0.15227138 1.0' },
    { at: .235405, value: [0, 0], easing: 'cubicBezier 0.67330384 0.015789473 0.32669616 1.0' },
  ];
  if (motion.random === 'in') return { location, opacity: motion.opacity };
  const end = (gap: number, minimum: number) =>
    Math.max(minimum, 1 - gap / duration) * duration / motion.referenceMs;
  location.push(
    { at: Math.max(.236405, end(540, .40)), value: [0, 0] },
    { at: end(297, .45), value: offset.elbowOut, easing: offset.elbowOutE },
    { at: end(40, .50), value: offset.exit, easing: offset.exitE },
  );
  return { location, opacity: [
    { at: 0, value: 0 }, { at: .06, value: 1 },
    { at: end(297, .45), value: 1 }, { at: end(40, .50), value: 0 },
  ] };
}

function position(x: number, y: number) {
  return ([dx, dy]: Position) => `${fixed(x + dx)},${fixed(y + dy)},0.000000`;
}

function textLayer(unit: Unit, id: number, parent: number, fontSize: number, settings: Settings, index: number, font: string) {
  const motion: Motion = motions[settings.motion];
  const duration = unit.end - unit.start;
  const { location, opacity } = motionTracks(motion, index, duration);
  // Preserve source timing when it fits. Short layers scale every track together.
  const last = Math.max(...[location, opacity, motion.scale, motion.rotation, motion.blur]
    .map((track) => track?.at(-1)?.at ?? 0));
  const timeScale = motion.referenceMs / Math.max(duration, last * motion.referenceMs);
  const fill = '#FF' + unit.color.slice(1).toUpperCase();
  const scale = fixed(motion.scaleValue ?? 1);
  const property = <T>(name: string, track: readonly Key<T>[] | undefined, format: (value: T) => string) =>
    track ? `<${name}>${keys(track, timeScale, format)}</${name}>` : '';
  const blur = motion.blur ? `    <effect id="com.alightcreative.effects.gaussianblur" locallyApplied="true">
      <property name="strength" type="float">${keys(motion.blur, timeScale, fixed)}</property>
    </effect>\n` : '';
  return `  <text id="${id}" label="${escape(unit.value)}" parent="${parent}" startTime="${unit.start}" endTime="${unit.end}" fillType="color" size="${fixed(fontSize / (motion.scaleValue ?? 1))}" font="imported?name=${font}" wrapWidth="1200" align="center">
    <transform>
      ${property('location', location, position(unit.x, unit.y))}
      <pivot value="0.000000,${fixed(motion.pivot ?? 0)}"/>
      ${motion.scale ? property('scale', motion.scale, ([x, y]) => `${fixed(x)},${fixed(y)}`) : `<scale value="${scale},${scale}"/>`}
      ${property('rotation', motion.rotation, fixed)}
      ${property('opacity', opacity, fixed)}
    </transform>
    <fillColor value="${fill}"/>
${blur}    <content>${escape(unit.value)}</content>
  </text>`;
}

function exportLayers(plan: Plan, settings: Settings, font: string) {
  const motion: Motion = motions[settings.motion];
  const wordMotion = motion.wordMotion;
  const groups = new Map<string, { parent: number; anchor: Unit }>();
  const wordStarts = new Map<string, number>();
  if (wordMotion) {
    for (const { word, start } of plan.units) {
      wordStarts.set(word, Math.min(wordStarts.get(word) ?? start, start));
    }
  }
  let id = 9;
  return plan.units.map((unit, index) => {
    if (!wordMotion) return textLayer(unit, id++, 8, plan.fontSize, settings, index, font);
    let group = groups.get(unit.word);
    let parentXml = '';
    if (!group) {
      group = { parent: id++, anchor: unit };
      groups.set(unit.word, group);
      const start = wordStarts.get(unit.word) ?? unit.start;
      const scale = wordMotion.referenceMs / (plan.duration - start);
      parentXml = `  <nullobj id="${group.parent}" label="Null 1" parent="8" startTime="${start}" endTime="${plan.duration}" fillType="none">
    <transform><location>${keys(wordMotion.location, scale, position(unit.x, unit.y))}</location></transform>
  </nullobj>\n`;
    }
    const local = { ...unit, x: unit.x - group.anchor.x, y: unit.y - group.anchor.y };
    return parentXml + textLayer(local, id++, group.parent, plan.fontSize, settings, index, font);
  }).join('\n');
}

export function textXml(plan: Plan, settings: Settings, font = FONT_NAME) {
  if (!/^[a-z0-9_-]{1,64}\.(ttf|otf)$/i.test(font)) throw Error('Nama file font tidak valid.');
  if (!plan.units.length) throw Error('Masukkan teks untuk diekspor.');
  if (plan.units.some(({ color }) => !/^#[0-9a-f]{6}$/i.test(color))) throw Error('Warna teks tidak valid.');
  return `<?xml version="1.0" encoding="UTF-8"?>
<scene title="Animasi Teks 2D" width="1080" height="1080" exportWidth="1920" exportHeight="1080" bgcolor="#FF000000" totalTime="${plan.duration}" fps="60" modifiedTime="${Date.now()}" amver="859" ffver="107" am="com.alightcreative.motion/6.2.53" amplatform="ios" precompose="dynamicResolution" retime="freeze">
  <bookmark t="0"/>
${exportLayers(plan, settings, font)}
  <nullobj id="8" label="Null 1" startTime="0" endTime="${plan.duration}" fillType="none">
    <transform><location value="540.000000,540.000000,0.000000"/></transform>
  </nullobj>
</scene>
`;
}
