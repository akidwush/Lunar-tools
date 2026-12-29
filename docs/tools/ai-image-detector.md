# Lunar Image Forensics Engine · Phase 01

LIFE adalah fondasi offline CPU dengan entry point `src/tools/ai-image-detector/index.ts`. Engine ini berstatus core internal. Tidak ada ID katalog terdaftar, UI, API eksekusi, backend atau kebutuhan membership pada fase ini.

```ts
import { analyzeImage } from '../../src/tools/ai-image-detector/index.ts';

const result = await analyzeImage(
  { width: 1, height: 1, rgba: Uint8Array.of(255, 255, 255, 255) },
  { signal: new AbortController().signal },
);
```

Kirim RGBA8 straight-alpha sRGB dengan dimensi positif. `originalBytes` dan `file` opsional dipakai untuk metadata lokal. Jangan ubah/detach buffer selama tugas berjalan. Saat integrasi Worker, transfer kepemilikan buffer dan abaikan hasil jika job telah dibatalkan. Engine meminjam buffer tanpa copy per piksel dan tidak bergantung pada DOM, jaringan, React, decoder, model atau dependency baru. Decoder browser hanya digunakan oleh harness tes JPEG/PNG. Fitur valid berbentuk scalar/array dengan definisi satuan. Fitur tidak tersedia memakai status dan alasan. Klasifikasi tetap `not_evaluated`.

Batas awal 4096 per sisi dan 16.777.216 piksel, 24 MiB untuk byte file opsional, serta estimasi gabungan 96 MiB bagi view sumber yang dipinjam, byte file dan ruang kerja. Opsi `memoryLimitBytes` dapat menurunkan batas gabungan. Angka tersebut adalah batas kerja terukur pada Node dengan fixture sintetis dan bukan jaminan memori perangkat. Ringkasan maksimum 256 per sisi, hingga empat patch native maksimal 128 per sisi. Progress memiliki tahapan tervalidasi, scan warna, metadata, ekstraksi dan selesai. `AbortSignal` dicheck pada task boundary, dan `LifeError.code` membedakan dimensi, piksel, file, resource dan pembatalan.

- [Penelitian primer](../research/life/PHASE-01-RESEARCH.md)
- [Rumus dan batas metode](../research/life/PHASE-01-MATHEMATICS.md)
- [Benchmark dan robustness](../research/life/PHASE-01-BENCHMARK.md)
- [Laporan dan status](../research/life/PHASE-01-REPORT.md)
- [Kontrak handoff](../research/life/PHASE-02-HANDOFF.md)
