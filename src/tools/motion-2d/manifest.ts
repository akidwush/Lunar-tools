type LayerRecord = {
  file: string;
  name?: string;
  visible?: boolean;
  hidden?: boolean;
  effectiveHidden?: boolean;
  exportMode?: string;
  x?: number;
  y?: number;
  left?: number;
  top?: number;
  opacity?: number;
  groupPath?: unknown;
};
export type Manifest = { width: number; height: number; stacking: string; layers: LayerRecord[]; exportMode?: string };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseManifest(input: unknown): Manifest {
  if (!record(input) || typeof input.width !== 'number' || typeof input.height !== 'number' ||
      typeof input.stacking !== 'string' || !Array.isArray(input.layers) || input.layers.length > 96) {
    throw Error('Manifest layer PNG tidak valid.');
  }
  const layers = input.layers.map((layer: unknown): LayerRecord => {
    if (!record(layer) || typeof layer.file !== 'string' || layer.file.length > 1024 || !/\.png$/i.test(layer.file)) {
      throw Error('Nama file layer PNG tidak valid.');
    }
    const output: LayerRecord = { file: layer.file, groupPath: layer.groupPath };
    for (const key of ['name', 'exportMode'] as const) {
      const value = layer[key];
      if (typeof value === 'string') output[key] = value.slice(0, 1024);
    }
    for (const key of ['visible', 'hidden', 'effectiveHidden'] as const) {
      const value = layer[key];
      if (typeof value === 'boolean') output[key] = value;
    }
    for (const key of ['x', 'y', 'left', 'top', 'opacity'] as const) {
      const value = layer[key];
      if (typeof value === 'number' && Number.isFinite(value)) output[key] = value;
    }
    return output;
  });
  return { width: input.width, height: input.height, stacking: input.stacking, layers,
    exportMode: typeof input.exportMode === 'string' ? input.exportMode : undefined };
}
