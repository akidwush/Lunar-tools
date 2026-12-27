// Provider-neutral image and video compilers from Asu prompt-studio-core.js (d7ebeee).
export const profiles = {
  universal: { family: 'image', label: 'Universal Image', negative: true },
  midjourney: { family: 'image', label: 'Midjourney', negative: false },
  flux: { family: 'image', label: 'FLUX', negative: false },
  'stable-diffusion': { family: 'image', label: 'Stable Diffusion / SDXL', negative: true },
  ideogram: { family: 'image', label: 'Ideogram', negative: false },
  'universal-video': { family: 'video', label: 'Universal Video', negative: false },
  runway: { family: 'video', label: 'Runway', negative: false },
  veo: { family: 'video', label: 'Veo', negative: false },
  kling: { family: 'video', label: 'Kling', negative: false },
  hailuo: { family: 'video', label: 'Hailuo', negative: false },
  luma: { family: 'video', label: 'Luma', negative: false },
} as const;

export type Profile = keyof typeof profiles;
export const aspectRatios = ['1:1', '4:5', '3:4', '3:2', '4:3', '16:9', '9:16', '21:9'] as const;
export type AspectRatio = '' | (typeof aspectRatios)[number];
export const imageFields = [
  ['action', 'Aksi'], ['composition', 'Komposisi'], ['camera', 'Sudut kamera'],
  ['lighting', 'Pencahayaan'], ['color', 'Palet'], ['atmosphere', 'Suasana'], ['material', 'Material'],
] as const;
export const motionFields = [
  ['subjectMotion', 'Gerak subjek'], ['cameraMotion', 'Gerak kamera'], ['cameraStability', 'Stabilitas kamera'],
  ['environmentMotion', 'Gerak lingkungan'], ['speed', 'Kecepatan gerak'],
] as const;
type Field = (typeof imageFields)[number][0] | (typeof motionFields)[number][0] |
  'subject' | 'environment' | 'style' | 'exactText' | 'restrictions' | 'timeline' | 'continuity';
export type Blueprint = Partial<Record<Field, string>>;
export const MAX_DESCRIPTION = 4000;
export const MAX_FIELD = 800;
export const MAX_EXACT_TEXT = 500;

const clean = (value: string | undefined, max = MAX_FIELD) =>
  (value ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const sentence = (value?: string) => value?.trim() ? value.trim().replace(/[.\s]+$/, '') + '.' : '';
const joinSentences = (values: (string | undefined)[]) => values.map(sentence).filter(Boolean).join(' ');
const entries = (value: string | undefined, limit: number) => clean(value).split('\n').map((line) => line.trim()).filter(Boolean).slice(0, limit);

type Options = {
  profile: Profile;
  aspectRatio: AspectRatio;
  motionStrength: number;
  duration: string;
};

export function compilePrompt(input: Blueprint, options: Options) {
  const { profile, aspectRatio } = options;
  const subject = clean(input.subject, MAX_DESCRIPTION);
  if (subject.length < 3) throw Error('Deskripsikan subjek minimal 3 karakter.');
  const environment = clean(input.environment), style = clean(input.style);
  const parameters = aspectRatio ? { aspectRatio } : {};

  if (profiles[profile].family === 'video') {
    const subjectMotion = clean(input.subjectMotion) || 'subtle natural motion';
    const camera = clean(input.cameraMotion) || 'locked camera';
    const stability = clean(input.cameraStability) || 'stable and intentional';
    const environmentMotion = clean(input.environmentMotion) || 'subtle environmental response';
    const speed = clean(input.speed) || 'natural';
    const timeline = entries(input.timeline, 4);
    const continuity = entries(input.continuity, 12);
    const motionStrength = Math.round(Math.max(0, Math.min(options.motionStrength, 100)));
    const durationIntent = clean(options.duration, 40) || 'auto';
    return {
      prompt: joinSentences([
        'Subject motion: ' + subjectMotion,
        `Camera motion: ${camera}; ${stability}`,
        'Environment motion: ' + environmentMotion,
        `Motion speed: ${speed}; strength ${motionStrength}/100`,
        timeline.length ? 'Timeline: ' + timeline.join(' | ') : '',
        continuity.length ? 'Maintain continuity: ' + continuity.join(', ') : '',
        'Visual anchor: ' + joinSentences([subject, environment, style]),
      ]),
      negativePrompt: '',
      parameters: { ...parameters, durationIntent, motionStrength },
      motionPlan: { subject: subjectMotion, camera, environment: environmentMotion, speed, timeline },
    };
  }

  const exact = (input.exactText ?? '').replace(/\u0000/g, '').slice(0, MAX_EXACT_TEXT);
  const type = exact
    ? `Render the exact text ${JSON.stringify(exact)} verbatim; do not translate, paraphrase, respell, or add words.`
    : '';
  const prompt = joinSentences([
    subject, clean(input.action), environment, ...imageFields.slice(1).map(([key]) => clean(input[key])), style,
  ]);
  const negativePrompt = profiles[profile].negative ? entries(input.restrictions, 16).join(', ') : '';
  const profilePrompt = profile === 'flux'
    ? joinSentences([prompt, 'Use explicit spatial relationships, coherent anatomy, and natural descriptive language without tag spam', type])
    : profile === 'stable-diffusion' ? [prompt, type].filter(Boolean).join(', ')
    : joinSentences([prompt, type || (profile === 'ideogram' ? 'Keep any incidental text minimal and legible' : '')]);
  return {
    prompt: profilePrompt,
    negativePrompt,
    parameters: profile === 'midjourney' && aspectRatio
      ? { ...parameters, syntax: '--ar ' + aspectRatio.replace(':', ' ') } : parameters,
  };
}
