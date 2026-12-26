import { FilesetResolver, InteractiveSegmenter, type InteractiveSegmenterResult } from '@mediapipe/tasks-vision';
import simdLoader from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import basicLoader from '@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url';
import simdBinary from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import basicBinary from '@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url';
import model from './magic_touch.tflite?url';
import type { Mask, Point } from './mask';

export async function openSegmenter() {
  if (typeof OffscreenCanvas !== 'function') throw Error('Browser ini belum mendukung kanvas worker.');
  const simd = await FilesetResolver.isSimdSupported();
  const simdLoaderUrl = new URL(simd ? simdLoader : basicLoader, self.location.origin).href;
  return InteractiveSegmenter.createFromOptions(
    { wasmLoaderPath: simdLoaderUrl, wasmBinaryPath: new URL(simd ? simdBinary : basicBinary, self.location.origin).href },
    {
      baseOptions: { delegate: 'CPU', modelAssetPath: new URL(model, self.location.origin).href },
      outputCategoryMask: true,
      outputConfidenceMasks: true,
    },
  );
}

function pointIndex(width: number, height: number, point: Point) {
  return Math.min(height - 1, Math.floor(point.y * height)) * width + Math.min(width - 1, Math.floor(point.x * width));
}
const probability = (n: number) => n >= 0 && n <= 1 ? n : 1 / (1 + Math.exp(-n));

export function readMask(result: InteractiveSegmenterResult, point: Point): Mask {
  const category = result.categoryMask;
  if (category) {
    const labels = category.getAsUint8Array();
    const selected = labels[pointIndex(category.width, category.height, point)];
    const alpha = new Uint8Array(labels.length);
    let filled = 0;
    for (let i = 0; i < labels.length; i++) if (labels[i] === selected) {
      alpha[i] = 255;
      filled++;
    }
    if (filled > 0 && filled < labels.length * 0.98) return { width: category.width, height: category.height, alpha };
  }
  let best: { width: number; height: number; values: Float32Array; value: number } | undefined;
  for (const mask of result.confidenceMasks ?? []) {
    const values = mask.getAsFloat32Array();
    const value = values[pointIndex(mask.width, mask.height, point)];
    if (Number.isFinite(value) && (!best || value > best.value)) best = { width: mask.width, height: mask.height, values, value };
  }
  if (!best) throw Error('Objek tidak terdeteksi. Pilih titik lain.');
  const threshold = Math.max(0.08, Math.min(0.5, probability(best.value) * 0.55));
  const alpha = Uint8Array.from(best.values, (n) => Number.isFinite(n) && probability(n) >= threshold ? 255 : 0);
  if (!alpha.some(Boolean)) throw Error('Objek tidak terdeteksi. Pilih titik lain.');
  return { width: best.width, height: best.height, alpha };
}
