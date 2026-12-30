# Lunar Image Forensics Engine

LIFE is an offline CPU image analysis workspace and a pure TypeScript core. The workspace uses the existing Lunar route `/#/tools/ai-image-detector` and catalog access rules. Its registration defaults to Member and inactive. The browser accepts static JPG, PNG and WebP and displays estimated AI involvement and non-AI probabilities when the input passes the evidence and calibration-range checks. Reliability is low on the current reviewed benchmark, especially for photography. Details include the breakdown between AI generation and AI editing.

Once Lunar loads the page and Worker assets, it analyzes files on the device without sending the image or its metadata over the network. Use **Pilih gambar**, then **Periksa gambar**. **Batalkan** stops a job, and **Ganti gambar** clears the previous result. Files and results are held for the current session. The original file is never modified.

## Engine contracts

```ts
import { analyzeImage } from '../../src/tools/ai-image-detector/index.ts';

const result = await analyzeImage(
  { width: 1, height: 1, rgba: Uint8Array.of(255, 255, 255, 255) },
  { signal: new AbortController().signal },
);
```

Send straight-alpha sRGB RGBA8, with positive integer dimensions. Optional `originalBytes` and `file` provide local metadata. Do not modify or detach a borrowed pixel buffer during analysis. `LifeReport` retains its Phase 01 `classification: 'not_evaluated'` contract. The Worker calls `assessImageOrigin(report, sourceQuality)` with a report built from the same 512-pixel sRGB JPEG representation used in calibration. The Worker analyzes one raster and preserves the original dimensions, preview, opaque coverage and metadata separately. The probability model is a local TypeScript artifact. Missing features, unsupported input and out-of-range measurements can withhold the estimate. Container metadata is displayed separately and does not act as a training label.

The core accepts up to 4096 pixels per side, 16,777,216 pixels, and 24 MiB of optional file bytes, bounded by a 96 MiB estimated working set. A caller can lower `memoryLimitBytes`. In the browser, a separate preflight budget also accounts for estimated decoding surfaces. Dimensions or file sizes below the individual limits can still exceed a memory estimate. The core uses an overview of up to 256 pixels per side and up to four native patches of up to 128 per side. Progress and cancellation are cooperative. The browser has a Worker watchdog for persistent stalls.

- [Phase 01 research](../research/life/PHASE-01-RESEARCH.md), [mathematics](../research/life/PHASE-01-MATHEMATICS.md), [benchmark](../research/life/PHASE-01-BENCHMARK.md) and [report](../research/life/PHASE-01-REPORT.md)
- [Phase 01 handoff](../research/life/PHASE-02-HANDOFF.md)
- [Phase 02 evidence, calibration protocol and evaluation](../research/life/PHASE-02-REPORT.md)
- [Phase 02 source-reviewed fitting and held-out test](../research/life/PHASE-02-CALIBRATION.md)
- [Phase 03 browser integration and validation](../research/life/PHASE-03-REPORT.md)

- [Calibrated probability model, corpus, and held-out metrics](../research/life/CALIBRATED-PROBABILITY.md)
