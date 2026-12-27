// Timing curves and seeded stagger from Asu's text-2d-engine.js (d7ebeee).
export const timingModes = {
  fixed: 'Langkah tetap',
  linear: 'Linear',
  smooth: 'Halus',
  fastStart: 'Awal cepat',
  slowStart: 'Awal lambat',
  random: 'Acak',
} as const;
type Mode = keyof typeof timingModes;
const curves = {
  linear: [.25, .75],
  smooth: [0, 1],
  fastStart: [.75, 1],
  slowStart: [0, .25],
} as const;

export type Timing = {
  timing: Mode;
  stagger: number;
  spread: number;
  randomness: number;
  seed: number;
};

export function layerStarts(count: number, { timing, stagger, spread, randomness, seed }: Timing) {
  const span = Math.max(spread, stagger * (count - 1));
  const seeded = (index: number) => {
    const value = Math.sin((index + 1) * 999 + seed * 77) * 10000;
    return value - Math.floor(value);
  };
  return Array.from({ length: count }, (_, index) => {
    if (timing === 'fixed') return stagger * index;
    const offset = Math.round((seeded(index + 31) - .5) * randomness / 100 * stagger * 2);
    if (timing === 'random') return Math.max(0, Math.round(seeded(index) * span) + offset);

    const position = count === 1 ? 0 : index / (count - 1);
    const [first, second] = curves[timing];
    const remaining = 1 - position;
    const progress = 3 * remaining ** 2 * position * first
      + 3 * remaining * position ** 2 * second + position ** 3;
    return Math.max(0, Math.round(progress * span) + offset);
  });
}
