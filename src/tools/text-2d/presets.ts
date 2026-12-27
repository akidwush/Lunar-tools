// Numerical presets from the Asu flat-text engine, d7ebeee.
type Vector = readonly [number, number];
export type Key<T> = { at: number; value: T; easing?: string };
export type Motion = {
  name: string; referenceMs: number; location?: readonly Key<Vector>[];
  pivot?: number; scaleValue?: number; scale?: readonly Key<Vector>[];
  rotation?: readonly Key<number>[]; opacity?: readonly Key<number>[]; blur?: readonly Key<number>[];
  random?: 'in' | 'inOut'; wordMotion?: { referenceMs: number; location: readonly Key<Vector>[] };
};

export const motions = {
  blur: {
    name: 'Blur', referenceMs: 1999,
    pivot: 39.666653,
    scaleValue: 2.14085,
    location: [
      { at: 0, value: [396, 0] },
      { at: 0.325163, value: [0, 0], easing: 'cubicBezier 0.0 0.0 0.040176973 1.0' },
    ],
    opacity: [
      { at: 0.0385, value: 0 },
      { at: 0.172, value: 1 },
    ],
    blur: [
      { at: 0, value: 0.15 },
      { at: 0.133567, value: 0 },
    ],
  },
  elastic: {
    name: 'Elastic', referenceMs: 1999,
    pivot: 39.666653,
    location: [
      { at: 0, value: [123, 0] },
      { at: 0.325163, value: [0, 0], easing: 'local elastic 0.5 1.0 0.0 0.30324566' },
    ],
    scale: [
      { at: 0, value: [0.000014, 0.000025] },
      { at: 0.2885, value: [2.14085, 2.14085], easing: 'local elastic 0.3960177 1.0 0.0 0.44754386' },
    ],
    rotation: [
      { at: 0, value: 28.536585 },
      { at: 0.333667, value: 0, easing: 'local elastic 0.44321534 1.0 0.06710528 0.7114035' },
    ],
  },
  jumpRotate: {
    name: 'Squish Rot', referenceMs: 1999,
    pivot: 39.666653,
    location: [
      { at: 0, value: [-6.333, 218.333] },
      { at: 0.325163, value: [0, 0], easing: 'local elastic 0.5 1.0 0.0 0.4063158' },
    ],
    scale: [
      { at: 0, value: [0.000014, 0.000031] },
      { at: 0.397, value: [2.14085, 2.14085], easing: 'local elastic 0.5 1.0 0.0 1.0' },
    ],
    rotation: [
      { at: 0, value: 51.585365 },
      { at: 0.425213, value: 0, easing: 'local elastic 0.5 1.0 0.0 0.65368426' },
    ],
    opacity: [
      { at: 0.092046, value: 0 },
      { at: 0.167084, value: 1 },
    ],
  },
  jumpRotateUp: {
    name: 'Squish Up', referenceMs: 1999,
    pivot: 39.666653,
    location: [
      { at: 0, value: [0, -230.003] },
      { at: 0.325163, value: [0, 0], easing: 'local elastic 0.5 1.0 0.0 0.4063158' },
    ],
    scale: [
      { at: 0, value: [0.000014, 0.000031] },
      { at: 0.397, value: [2.14085, 2.14085], easing: 'local elastic 0.5 1.0 0.0 1.0' },
    ],
    rotation: [
      { at: 0, value: -46.097561 },
      { at: 0.425213, value: 0, easing: 'local elastic 0.5 1.0 0.0 0.65368426' },
    ],
    opacity: [
      { at: 0.092046, value: 0 },
      { at: 0.167084, value: 1 },
    ],
  },
  rotateUpCopy: {
    name: 'Up', referenceMs: 1999,
    pivot: -34.000004,
    location: [
      { at: 0, value: [0, -100.667] },
      { at: 0.325163, value: [0, 0], easing: 'local elastic 0.5 1.0 0.0 0.4063158' },
    ],
    scale: [
      { at: 0, value: [0.000014, 0.000031] },
      { at: 0.397, value: [2.14085, 2.14085], easing: 'local elastic 0.5 1.0 0.0 1.0' },
    ],
    rotation: [
      { at: 0, value: -46.097561 },
      { at: 0.425213, value: 0, easing: 'local elastic 0.5 1.0 0.0 0.65368426' },
    ],
  },
  moveBounce: {
    name: 'Bounce Move', referenceMs: 1999,
    pivot: 36.333332,
    location: [
      { at: 0, value: [135.33319, 0] },
      { at: 0.333667, value: [0, 0], easing: 'cubicBezier 0.0 0.20526315 0.0014749262 1.0' },
    ],
    scale: [
      { at: 0, value: [1, 0] },
      { at: 0.351, value: [1, 1], easing: 'local elastic 0.33554572 1.0 0.16192983 0.60833335' },
    ],
    opacity: [
      { at: 0, value: 0 },
      { at: 0.146073, value: 1 },
    ],
    wordMotion: {
      referenceMs: 2541, location: [
        { at: 0, value: [-97.333374, 1.000061] },
        { at: 0.095977, value: [48.852356, 0], easing: 'cubicBezier 0.0 0.0 0.20094393 1.0' },
        { at: 0.3253, value: [0, 0], easing: 'cubicBezier 0.42 0.0 0.100648955 1.0' },
      ],
    },
  },
  stretchHalf: {
    name: 'Stretch Half', referenceMs: 1999,
    location: [
      { at: 0, value: [217.333313, 0] },
      { at: 0.229615, value: [0, 0], easing: 'cubicBezier 0.0 0.0 0.16407079 1.0' },
    ],
    scale: [
      { at: 0, value: [1, 0] },
      { at: 0.083542, value: [1, 2.098188], easing: 'cubicBezier 0.33997053 0.8105263 0.32227138 1.0' },
      { at: 0.351, value: [1, 1], easing: 'cubicBezier 0.8860767 0.0 0.22306783 1.0' },
      { at: 0.729865, value: [1, 1] },
      { at: 0.7675, value: [1, 0.892857], easing: 'cubicBezier 0.42 0.0 0.58 1.0' },
      { at: 0.8925, value: [1, 1.88244], easing: 'cubicBezier 0.43952802 0.0 0.0 1.0' },
      { at: 0.97999, value: [1, 0.000016], easing: 'cubicBezier 1.0 0.0 0.75 0.75' },
    ],
    opacity: [
      { at: 0, value: 0 },
      { at: 0.021011, value: 1 },
    ],
  },
  blurUp: {
    name: 'Blur Up', referenceMs: 2958,
    location: [
      { at: 0, value: [0, 177.333327] },
      { at: 0.155173, value: [0, 0], easing: 'cubicBezier 0.0 0.0 0.16407079 1.0' },
    ],
    opacity: [
      { at: 0, value: 0 },
      { at: 0.054064, value: 1 },
    ],
    blur: [
      { at: 0, value: 0.06 },
      { at: 0.124684, value: 0 },
    ],
  },
  randomIn: {
    name: 'Random In', referenceMs: 2124,
    opacity: [
      { at: 0, value: 0 },
      { at: 0.06, value: 1 },
    ],
    random: 'in',
  },
  randomInOut: {
    name: 'Random In & Out', referenceMs: 2124,
    random: 'inOut',
  },
} as const satisfies Record<string, Motion>;

export const randomOffsets = [
  {
    start: [178.667, 112.667], elbowIn: [5, 112.667],
    elbowOut: [0, -120], elbowOutE: 'cubicBezier 0.8724189 0.0 0.57743365 0.9631579',
    exit: [-92.336, -116.333], exitE: 'cubicBezier 0.7979351 0.0 0.4461652 1.0',
  },
  {
    start: [-124.664, -93.669], elbowIn: [-1.858, -93.669],
    elbowOut: [-82.333, 2], elbowOutE: 'cubicBezier 0.7337758 0.0 0.41666666 1.0',
    exit: [-81.91, 104.333], exitE: 'cubicBezier 0.6983776 0.0 0.49041298 1.0',
  },
  {
    start: [118.938, 98.338], elbowIn: [5.332, 109.768],
    elbowOut: [-0.026, -122.296], elbowOutE: 'cubicBezier 0.5980826 0.0 0.37241888 1.0',
    exit: [130.333, -134.667], exitE: 'cubicBezier 0.6246313 0.0 0.5317109 1.0',
  },
  {
    start: [118.938, -110.329], elbowIn: [-1.291, -96.228],
    elbowOut: [0.333, 96], elbowOutE: 'cubicBezier 0.649705 0.0 0.4181416 1.0',
    exit: [-145.667, 101.333], exitE: 'cubicBezier 0.7352507 0.0 0.42846608 1.0',
  },
  {
    start: [-101.298, 85.602], elbowIn: [-1.298, 78.106],
    elbowOut: [0, -118.89], elbowOutE: 'cubicBezier 0.64675516 0.0 0.3561947 1.0',
    exit: [0, -10.223], exitE: 'cubicBezier 0.7721239 0.0 0.42256638 1.0',
  },
  {
    start: [178.667, 112.667], elbowIn: [5, 112.667],
    elbowOut: [-269, 1.885], elbowOutE: 'cubicBezier 0.8207965 0.0 0.39159292 1.0',
    exit: [-269, -139.451], exitE: 'cubicBezier 0.7116519 0.023684211 0.41961652 1.0',
  },
  {
    start: [-124.664, -93.669], elbowIn: [-1.858, -93.669],
    elbowOut: [0, 97.12], elbowOutE: 'cubicBezier 0.7632743 0.0 0.46828908 1.0',
    exit: [135, 95.453], exitE: 'cubicBezier 0.7912979 0.0 0.59513277 0.95526314',
  },
  {
    start: [118.938, 98.338], elbowIn: [5.332, 109.768],
    elbowOut: [5.332, -128.333], elbowOutE: 'cubicBezier 0.7219764 0.0 0.38569322 1.0',
    exit: [-161.333, -128.333], exitE: 'cubicBezier 0.7632743 0.0 0.45501474 1.0',
  },
  {
    start: [118.938, -110.329], elbowIn: [-1.291, -96.228],
    elbowOut: [9, 99], elbowOutE: 'cubicBezier 0.6143068 0.05263158 0.41519174 1.0',
    exit: [307.333, 99], exitE: 'cubicBezier 0.7794985 0.0 0.41961652 0.9894737',
  },
  {
    start: [-101.298, 85.602], elbowIn: [-1.298, 78.106],
    elbowOut: [6.021, -128.333], elbowOutE: 'cubicBezier 0.6423304 0.0 0.29277286 0.92368424',
    exit: [161.354, -128.333], exitE: 'cubicBezier 0.7912979 0.0 0.47566372 1.0',
  },
  {
    start: [138.702, -90.583], elbowIn: [-1.605, -90.158],
    elbowOut: [-197.025, 0], elbowOutE: 'cubicBezier 0.66297936 0.0 0.4358407 1.0',
    exit: [-197.025, -152], exitE: 'cubicBezier 0.66150445 0.0 0.5140118 1.0',
  },
  {
    start: [104.336, 78.106], elbowIn: [-1.298, 78.106],
    elbowOut: [-103.576, 0], elbowOutE: 'cubicBezier 0.8119469 0.0 0.4019174 1.0',
    exit: [-103.576, -134.4], exitE: 'cubicBezier 0.60103244 0.0 0.49778762 1.0',
  },
  {
    start: [-105.601, -81.239], elbowIn: [0.97, -81.239],
    elbowOut: [0.97, 95.453], elbowOutE: 'cubicBezier 0.7632743 0.0 0.39749262 1.0',
    exit: [-146.364, 95.453], exitE: 'cubicBezier 0.8045723 0.0 0.36651918 1.0',
  },
] as const;
