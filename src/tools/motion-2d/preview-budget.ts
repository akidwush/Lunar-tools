// Asu's two-tier playback budget. Rig and export stay in document pixels.
export function previewScale(displayScale: number, dpr: number, quality: number, editing: boolean) {
  const density = editing ? Math.min(2, dpr) : Math.min(dpr, 1.5) * quality;
  return Math.min(1, displayScale * Math.max(1, density));
}

export class PreviewBudget {
  quality = 1;
  private start: number | null = null;
  private frames = 0;
  private fast = 0;

  reset() {
    this.start = null;
    this.frames = 0;
    this.fast = 0;
  }

  sample(now: number) {
    if (this.start === null) {
      this.start = now;
      return;
    }
    this.frames++;
    const elapsed = now - this.start;
    if (elapsed < 1200) return;
    const fps = this.frames * 1000 / elapsed;
    this.start = now;
    this.frames = 0;
    this.fast = fps > 54 ? this.fast + 1 : 0;
    if (fps < 29) this.quality = 2 / 3;
    else if (this.fast >= 5) this.quality = 1;
  }
}
