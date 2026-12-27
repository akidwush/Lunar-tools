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

const MEASUREMENT_MS = 10_000;

function summarize(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    meanMs: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    maxMs: sorted[sorted.length - 1],
  };
}

// Asu records the ordinary preview path, without forcing a GPU readback.
export class PreviewRun {
  private times: number[] = [];
  private submit: number[] = [];
  private sizes: { frame: number; width: number; height: number }[] = [];

  record(now: number, cost: number, { width, height }: Pick<HTMLCanvasElement, 'width' | 'height'>) {
    this.times.push(now);
    this.submit.push(cost);
    const previous = this.sizes.at(-1);
    if (!previous || previous.width !== width || previous.height !== height) {
      this.sizes.push({ frame: this.times.length - 1, width, height });
    }
    const elapsedMs = now - this.times[0];
    if (elapsedMs < MEASUREMENT_MS) return;
    const intervals = this.times.slice(1).map((value, index) => value - this.times[index]);
    return {
      elapsedMs,
      frames: this.times.length,
      fps: intervals.length * 1000 / elapsedMs,
      interval: summarize(intervals),
      submit: summarize(this.submit),
      over50ms: intervals.filter((value) => value > 50).length,
      sizes: this.sizes,
    };
  }
}
