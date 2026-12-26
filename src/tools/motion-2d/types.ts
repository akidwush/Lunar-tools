import type { roles } from './core.ts';

export type Role = typeof roles[number];
export type Point = { x: number; y: number };
export type Box = Point & { w: number; h: number };
export type Component = Box & { area: number };
export type Eye = Box & { dx: number; dy: number; top: number; bottom: number; tilt: number; limitX: number; limitY: number; enabled: boolean };
export type Bone = Point & { name: string; parent: number };
export type Affine = [number, number, number, number, number, number];
export type Fabric = { pin: number; sway: number };
export type Layer = {
  id: number;
  name: string;
  role: Role;
  visible: boolean;
  opacity: number;
  box: Box;
  alpha: Uint8Array<ArrayBuffer>;
  image: HTMLCanvasElement;
  parts?: Component[];
  hemProfile?: { b: Box; hem: Float32Array };
};
export type Project = { w: number; h: number; layers: Layer[]; manifest: boolean };
export type Binding = {
  id: number;
  role: Role;
  visible: boolean;
  pivot: Point;
  influence: number;
  bind: number;
  chains: Point[][];
  targets?: (Point | null)[];
  pinnedShoulders?: boolean[];
  followFace?: boolean;
  contact?: boolean;
  fabric?: Fabric;
};
export type Moves = {
  body?: 'breathe' | 'sway' | 'still';
  head?: 'turn' | 'nod' | 'tilt' | 'still';
  eye?: 'slow' | 'double' | 'still';
  mouth?: 'speak' | 'smile' | 'still';
  arm?: 'relax' | 'wave' | 'still';
  cloth?: 'soft' | 'flutter' | 'still';
  accessory?: 'swing' | 'bounce' | 'still';
  hair?: 'breeze' | 'gust' | 'still';
};
export type Rig = {
  version: 1;
  evidence: { neck: boolean; chest: boolean; hips: boolean; shoulders: boolean };
  source: string;
  bones: Bone[];
  eyes: Eye[];
  body: Box;
  face: Box;
  layers: Binding[];
  simple?: Moves;
};
export type Visual = {
  turn: number; pitch: number; cloth: number; arms: number; accessories: number;
  rest: boolean; transparent: boolean; expression: string; intensity: number; blink: boolean;
  blinkSpeed: number; interval: number; gazeX: number; gazeY: number; tracking: boolean;
  mouth: boolean; background: [number, number, number];
  nod?: boolean; lips?: Moves['mouth']; bounce?: boolean;
};
export type VideoSample = { data: Uint8Array<ArrayBuffer>; timestamp: number; key: boolean; alpha?: Uint8Array<ArrayBuffer> };
export type Draw = (phase: number) => void;
export type Progress = (done: number, total: number) => void;
