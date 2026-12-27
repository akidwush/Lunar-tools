// Native flattened XML flow from Asu's text-2d-engine.js. The two free
// keyframe-only presets are from text-2d-presets.js. No XML/GIF templates.
type Key = { at: number; value: number; easing?: string };
type Motion = {
  name: string;
  referenceMs: number;
  offset: [number, number];
  settle: Key;
  opacity: readonly Key[];
  blur: readonly Key[];
  pivot?: number;
  scale?: number;
};

export const motions = {
  blur: {
    name: 'Blur',
    referenceMs: 1999,
    offset: [396, 0],
    settle: { at: 0.325163, value: 0, easing: 'cubicBezier 0.0 0.0 0.040176973 1.0' },
    opacity: [{ at: 0.0385, value: 0 }, { at: 0.172, value: 1 }],
    blur: [{ at: 0, value: 0.15 }, { at: 0.133567, value: 0 }],
    pivot: 39.666653,
    scale: 2.140850,
  },
  blurUp: {
    name: 'Blur Up',
    referenceMs: 2958,
    offset: [0, 177.333327],
    settle: { at: 0.155173, value: 0, easing: 'cubicBezier 0.0 0.0 0.16407079 1.0' },
    opacity: [{ at: 0, value: 0 }, { at: 0.054064, value: 1 }],
    blur: [{ at: 0, value: 0.06 }, { at: 0.124684, value: 0 }],
  },
} as const satisfies Record<string, Motion>;

export const FONT_NAME = 'NotoSans-Regular.ttf';
export const MAX_TEXT = 240;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const fixed = (number: number) => number.toFixed(6);
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[char]!);
export type Settings = {
  motion: keyof typeof motions;
  unit: 'character' | 'word';
  duration: number;
  stagger: number;
  spacing: number;
  extend: boolean;
  color: string;
};
export const initialSettings: Settings = {
  motion: 'blurUp', unit: 'character', duration: 2000, stagger: 80, spacing: 60, extend: true, color: '#faf7ff',
};

type Unit = { value: string; x: number; y: number; start: number; end: number };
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
    let left = -width / 2;
    return tokens.flatMap((value, token) => {
      const x = (left + widths[token] / 2) * fit;
      left += widths[token] + gap;
      return /\S/u.test(value) ? [{ value, x, y, fit }] : [];
    });
  });
  const duration = Math.max(1000, settings.duration + Math.max(0, units.length - 1) * settings.stagger);
  const fontSize = Math.min(48, settings.spacing * 0.76) * Math.min(1, ...units.map(({ fit }) => fit));
  return {
    duration, fontSize,
    units: units.map(({ value, x, y }, index) => {
      const start = index * settings.stagger;
      return { value, x, y, start, end: settings.extend ? duration : start + settings.duration };
    }),
  };
}

function textLayer(unit: Unit, id: number, plan: Plan, settings: Settings) {
  const motion: Motion = motions[settings.motion];
  const localDuration = unit.end - unit.start;
  function keyframe(key: Key, value = fixed(key.value)) {
    return `<kf t="${fixed(key.at * motion.referenceMs / localDuration)}" v="${value}"${key.easing ? ` e="${key.easing}"` : ''}/>`;
  }
  const locate = (x: number, y: number) => `${fixed(unit.x + x)},${fixed(unit.y + y)},0.000000`;
  const opacity = motion.opacity.map((key) => keyframe(key)).join('');
  const blur = motion.blur.map((key) => keyframe(key)).join('');
  const fill = '#FF' + settings.color.slice(1).toUpperCase();
  const pivot = motion.pivot ?? 0;
  const scale = fixed(motion.scale ?? 1);
  return `  <text id="${id}" label="${escape(unit.value)}" parent="8" startTime="${unit.start}" endTime="${unit.end}" fillType="color" size="${fixed(plan.fontSize / (motion.scale ?? 1))}" font="imported?name=${FONT_NAME}" wrapWidth="1200" align="center">
    <transform>
      <location>${keyframe({ at: 0, value: 0 }, locate(...motion.offset))}${keyframe(motion.settle, locate(0, 0))}</location>
      <pivot value="0.000000,${fixed(pivot)}"/>
      <scale value="${scale},${scale}"/>
      <opacity>${opacity}</opacity>
    </transform>
    <fillColor value="${fill}"/>
    <effect id="com.alightcreative.effects.gaussianblur" locallyApplied="true">
      <property name="strength" type="float">${blur}</property>
    </effect>
    <content>${escape(unit.value)}</content>
  </text>`;
}

export function textXml(plan: Plan, settings: Settings) {
  if (!plan.units.length) throw Error('Masukkan teks untuk diekspor.');
  if (!/^#[0-9a-f]{6}$/i.test(settings.color)) throw Error('Warna teks tidak valid.');
  return `<?xml version="1.0" encoding="UTF-8"?>
<scene title="Animasi Teks 2D" width="1080" height="1080" exportWidth="1920" exportHeight="1080" bgcolor="#FF000000" totalTime="${plan.duration}" fps="60" modifiedTime="${Date.now()}" amver="859" ffver="107" am="com.alightcreative.motion/6.2.53" amplatform="ios" precompose="dynamicResolution" retime="freeze">
  <bookmark t="0"/>
${plan.units.map((unit, index) => textLayer(unit, index + 9, plan, settings)).join('\n')}
  <nullobj id="8" label="Null 1" startTime="0" endTime="${plan.duration}" fillType="none">
    <transform><location value="540.000000,540.000000,0.000000"/></transform>
  </nullobj>
</scene>
`;
}
