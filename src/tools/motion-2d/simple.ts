import type { Binding, Moves, Rig, Visual } from './types.ts';
import type { defaults } from './physics.ts';
export type Options = typeof defaults & Visual;
// Store only explicit choices. Removing a choice restores the underlying
// Motion controls without replacing manual bindings, pivots or chains.
export const parts = {
  hair: {
    name: 'Rambut',
    icon: 'hair',
    moves: {
      breeze: ['Semilir', 'calm', 'Helai rambut terayun pelan mengikuti arah angin.'],
      gust: ['Tertiup', 'wind', 'Hembusan kuat menggerakkan rambut depan dan belakang.'],
      still: ['Diam', 'pause', 'Rambut mengikuti kepala tanpa ayunan helai.'],
    },
  },
  head: {
    name: 'Kepala',
    icon: 'head',
    moves: {
      turn: ['Menoleh 2.5D', 'tilt', 'Geser bidang wajah dan rambut pada kepala berlayer.'],
      nod: ['Angguk', 'nod', 'Kepala bergerak naik turun dua kali setiap putaran.'],
      tilt: ['Miring', 'tilt', 'Kepala miring perlahan ke kiri dan kanan.'],
      still: ['Diam', 'pause', 'Kepala hanya mengikuti gerakan tubuh.'],
    },
  },
  eye: {
    name: 'Mata',
    icon: 'eye',
    moves: {
      slow: ['Perlahan', 'eye', 'Kelopak menutup perlahan sekali setiap putaran.'],
      double: ['Dua kali', 'blink', 'Kedua mata berkedip dua kali setiap putaran.'],
      still: ['Terbuka', 'pause', 'Mata mengikuti ekspresi tanpa berkedip.'],
    },
  },
  mouth: {
    name: 'Mulut',
    icon: 'mouth',
    moves: {
      speak: ['Bicara', 'speak', 'Bibir bergerak dengan ritme bicara tanpa audio.'],
      smile: ['Senyum', 'mouth', 'Sudut bibir terangkat perlahan lalu kembali.'],
      still: ['Diam', 'pause', 'Bibir hanya mengikuti kepala dan ekspresi.'],
    },
  },
  arm: {
    name: 'Lengan',
    icon: 'arm',
    moves: {
      relax: ['Santai', 'calm', 'Bahu dan siku berayun pelan.'],
      wave: ['Lentur', 'motion', 'Siku dan pergelangan bergerak lebih aktif.'],
      still: ['Diam', 'pause', 'Lengan mengikuti tubuh tanpa ayunan tambahan.'],
    },
  },
  body: {
    name: 'Tubuh',
    icon: 'body',
    moves: {
      breathe: ['Bernapas', 'idle', 'Dada mengembang dan turun perlahan.'],
      sway: ['Bergoyang', 'motion', 'Tubuh dan bagian yang menempel ikut bergoyang.'],
      still: ['Diam', 'pause', 'Hentikan napas dan ayunan tubuh.'],
    },
  },
  cloth: {
    name: 'Pakaian',
    icon: 'shirt',
    moves: {
      soft: ['Ringan', 'calm', 'Ujung kain berayun lembut.'],
      flutter: ['Berkibar', 'wind', 'Kain berkibar dari batas yang diatur di Rig.'],
      still: ['Diam', 'pause', 'Pakaian mengikuti tubuh tanpa kibaran.'],
    },
  },
  accessory: {
    name: 'Aksesori',
    icon: 'gem',
    moves: {
      swing: ['Ayun', 'tilt', 'Hiasan yang menggantung berayun dari kaitnya.'],
      bounce: ['Pantul', 'motion', 'Hiasan bergerak lebih cepat dengan pantulan kecil.'],
      still: ['Diam', 'pause', 'Hiasan hanya mengikuti tempatnya terpasang.'],
    },
  },
};

export function partFor(c: Binding, rig: Rig): keyof Moves | null {
  if (!c.visible) return null;
  switch (c.role) {
    case 'frontHair':
    case 'backHair':
      return c.chains.length ? 'hair' : 'head';
    case 'face':
    case 'ear':
      return 'head';
    case 'eye':
      return rig.eyes.some((e) => e.enabled) ? 'eye' : 'head';
    case 'mouth':
    case 'arm':
    case 'body':
    case 'cloth':
      return c.role;
    case 'headwear':
      return c.chains.length ? 'accessory' : 'head';
    case 'earring':
    case 'ribbon':
    case 'ornament':
    case 'necklace':
      return c.chains.length ? 'accessory' : null;
    default:
      return null;
  }
}

export function partGroups(rig: Rig) {
  const groups = new Map<string, number>();
  for (const layer of rig.layers) {
    const key = partFor(layer, rig);
    if (key && !groups.has(key)) groups.set(key, layer.id);
  }
  return groups;
}

// A hidden head or body must not drive visible children with an invisible
// override. Keep the saved choice so showing the layer restores its movement.
export function visibleMoves(rig: Rig): Moves | undefined {
  if (!rig.simple) return;
  const groups = partGroups(rig);
  const enabled = { ...rig.simple };
  for (const key in parts) if (isPart(key) && !groups.has(key)) delete enabled[key];
  return enabled;
}

export function isPart(key: string): key is keyof Moves {
  return Object.hasOwn(parts, key);
}

export function isMove(key: keyof Moves, value: unknown): value is NonNullable<Moves[keyof Moves]> {
  return typeof value === 'string' && Object.hasOwn(parts[key].moves, value);
}

// Resolve once for the whole frame. Hair gets its own wind settings so a
// gust never changes a cloth or accessory solver on the same character.
export function resolveMoves(options: Options, moves: Moves = {}) {
  const pose = { ...options };
  switch (moves.body) {
    case 'breathe':
      pose.breath = 1.7;
      pose.motion = 0.12;
      break;
    case 'sway':
      pose.breath = 0.75;
      pose.motion = 1.85;
      break;
    case 'still':
      pose.breath = pose.motion = 0;
      break;
  }
  pose.nod = moves.head === 'nod';
  if (moves.head) {
    pose.head = moves.head === 'tilt' ? 2 : moves.head === 'turn' ? 0.7 : 0;
    pose.turn = moves.head === 'turn' ? 1.35 : 0;
    pose.pitch = moves.head === 'turn' ? 0.8 : 0;
  }
  if (moves.eye) {
    pose.blink = moves.eye !== 'still';
    pose.interval = options.duration / (moves.eye === 'double' ? 2 : 1);
    pose.blinkSpeed = moves.eye === 'slow' ? 0.52 : 1.15;
  }
  if (moves.mouth) pose.mouth = moves.mouth === 'speak';
  pose.lips = moves.mouth;
  if (moves.arm) pose.arms = { relax: 0.55, wave: 1.85, still: 0 }[moves.arm];
  if (moves.accessory) pose.accessories = { swing: 1.3, bounce: 1.7, still: 0 }[moves.accessory];
  pose.bounce = moves.accessory === 'bounce';
  if (moves.cloth) pose.cloth = { soft: 0.7, flutter: 1.55, still: 0 }[moves.cloth];
  const fabric =
    moves.cloth === 'flutter' || moves.cloth === 'soft'
      ? { ...pose, wind: moves.cloth === 'flutter' ? 1.9 : 0.6 }
      : pose;
  let hair = pose;
  if (moves.hair === 'gust')
    hair = { ...pose, wind: 2.4, turbulence: 0.82, frequency: 3, wave: 1.2, flexibility: 0.8 };
  if (moves.hair === 'breeze') hair = { ...pose, wind: 0.55, turbulence: 0.22, frequency: 2, wave: 0.75 };
  return { pose, fabric, hair, holdHair: moves.hair === 'still' };
}
