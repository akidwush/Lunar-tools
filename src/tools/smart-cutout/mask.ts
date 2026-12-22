export type Point = { x: number; y: number; kind: 'add' | 'remove' };
export type Mask = { width: number; height: number; alpha: Uint8Array };

export function fit(width: number, height: number, scale: number) {
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))] as const;
}

export function combineMasks(candidates: { mask: Mask; kind: Point['kind'] }[]) {
  const first = candidates.find(({ kind }) => kind === 'add')?.mask;
  if (!first) return undefined;
  const alpha = new Uint8Array(first.alpha.length);
  for (const { mask, kind } of candidates) {
    if (mask.width !== first.width || mask.height !== first.height || mask.alpha.length !== alpha.length) throw Error('Ukuran mask berbeda.');
    if (kind === 'add') for (let i = 0; i < alpha.length; i++) alpha[i] |= mask.alpha[i];
  }
  for (const { mask, kind } of candidates) {
    if (kind === 'remove') for (let i = 0; i < alpha.length; i++) if (mask.alpha[i]) alpha[i] = 0;
  }
  if (!alpha.some(Boolean)) throw Error('Objek tidak terdeteksi. Pilih titik lain.');
  return { width: first.width, height: first.height, alpha };
}

export function cropMask(mask: Mask, width: number, height: number, enabled: boolean) {
  if (!enabled) return { x: 0, y: 0, width, height };
  let left = mask.width, top = mask.height, right = 0, bottom = 0;
  for (let i = 0; i < mask.alpha.length; i++) {
    if (!mask.alpha[i]) continue;
    const x = i % mask.width;
    const y = Math.floor(i / mask.width);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  const padX = Math.max(2, Math.round((right - left) * 0.03));
  const padY = Math.max(2, Math.round((bottom - top) * 0.03));
  const x = Math.floor(Math.max(0, left - padX) * width / mask.width);
  const y = Math.floor(Math.max(0, top - padY) * height / mask.height);
  return {
    x, y,
    width: Math.ceil(Math.min(mask.width, right + padX) * width / mask.width) - x,
    height: Math.ceil(Math.min(mask.height, bottom + padY) * height / mask.height) - y,
  };
}
