export const MODES = {
  'maximum-fidelity': 'Maximum Fidelity',
  'color-groups': 'Color Groups',
  'small-patch-cleanup': 'Small Patch Cleanup',
} as const;
export type Mode = keyof typeof MODES;
export type Options = {
  title: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  mode: Mode;
  nested: boolean;
  patchPercent: number;
  layers: { key: number; label: string; enabled: boolean }[];
};
