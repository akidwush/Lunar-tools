# Lunar Image Forensics Engine

LIFE is an offline CPU image analysis workspace and a pure TypeScript core. The workspace uses the existing Lunar route `/#/tools/ai-image-detector` and catalog access rules. Its registration defaults to Member and inactive. The browser accepts static JPG, PNG and WebP and displays measured evidence, limitations and the origin decision. Current calibration is unvalidated, so the decision is `Tidak pasti`.

Once Lunar loads the page and Worker assets, it analyzes files on the device without sending the image or its metadata over the network. Use **Pilih gambar**, then **Periksa gambar**. **Batalkan** stops a job, and **Ganti gambar** clears the previous result. Files and results are held for the current session. The original file is never modified.

## Engine contracts

```ts
import { analyzeImage } from '../../src/tools/ai-image-detector/index.ts';
import { assessImageOrigin } from '../../src/tools/ai-image-detector/origin/index.ts';

const result = await analyzeImage(
  { width: 1, height: 1, rgba: Uint8Array.of(255, 255, 255, 255) },
  { signal: new AbortController().signal },
);
const assessment = assessImageOrigin(result);
```

Send straight-alpha sRGB RGBA8, with positive integer dimensions. Optional `originalBytes` and `file` provide local metadata. Do not modify or detach a borrowed pixel buffer during analysis. `LifeReport` retains its Phase 01 `classification: 'not_evaluated'` contract. `assessImageOrigin()` supplies separately typed evidence and an abstention with reasons. Invalid features carry a status and reason instead of a numeric substitute. The core has no DOM, React, decoder, network, model or new dependency.

The core accepts up to 4096 pixels per side, 16,777,216 pixels, and 24 MiB of optional file bytes, bounded by a 96 MiB estimated working set. A caller can lower `memoryLimitBytes`. In the browser, a separate preflight budget also accounts for estimated decoding surfaces. Dimensions or file sizes below the individual limits can still exceed a memory estimate. The core uses an overview of up to 256 pixels per side and up to four native patches of up to 128 per side. Progress and cancellation are cooperative. The browser has a Worker watchdog for persistent stalls.

- [Phase 01 research](../research/life/PHASE-01-RESEARCH.md), [mathematics](../research/life/PHASE-01-MATHEMATICS.md), [benchmark](../research/life/PHASE-01-BENCHMARK.md) and [report](../research/life/PHASE-01-REPORT.md)
- [Phase 01 handoff](../research/life/PHASE-02-HANDOFF.md)
- [Phase 02 evidence, calibration protocol and evaluation](../research/life/PHASE-02-REPORT.md)
- [Phase 02 source-reviewed fitting and held-out test](../research/life/PHASE-02-CALIBRATION.md)
- [Phase 03 browser integration and validation](../research/life/PHASE-03-REPORT.md)
