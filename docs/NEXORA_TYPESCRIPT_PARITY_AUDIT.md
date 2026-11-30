# Audit Kesetaraan TypeScript — Lunar Auto Trace vs Nexora
**Tanggal:** 30 November 2026  
**Target:** PR #7, branch `refactor/typescript-tools`  
**Metode:** membandingkan source asli, memeriksa port TypeScript satu per satu, dan menguji kontrak dengan mock provider pada GitHub Actions. Tidak ada request ke provider sungguhan atau perubahan database.

## Sumber asli yang diverifikasi

- Nexora backend: [`lib/auto-trace.js`](https://github.com/akidwush/dika-nexora-ganteng/blob/main/lib/auto-trace.js), blob SHA `9be60224e35ead8d31dd13ed461977befeded76e`.
- Nexora browser: [`assets/js/features/image-vectorizer.js`](https://github.com/akidwush/dika-nexora-ganteng/blob/main/assets/js/features/image-vectorizer.js), blob SHA `e3e08bd74e2d4b1f04ad9f201e1ecda856735335`.
- Nexora policy: [`docs/AUTO_TRACE_VECTOR_INK_ONLY.md`](https://github.com/akidwush/dika-nexora-ganteng/blob/main/docs/AUTO_TRACE_VECTOR_INK_ONLY.md).
- **1000× viewport** berasal dari [Vectowasm `vecto-preview.js`](https://github.com/akidwush/Vectowasm/blob/main/Vecto.Browser/wwwroot/js/vecto-preview.js), **bukan** dari engine Auto Trace Nexora. Jangan menganggap kedua engine itu sama.

## Kesetaraan penting: port engine

| Perilaku/kontrak | Sumber Nexora | Target Lunar |
|---|---|---|
| Satu provider cloud tetap | `traceImageController`; tidak ada fallback/provider URL dari klien | `server/tools/auto-trace/engine.ts` mempertahankan endpoint dan satu POST |
| Tujuh parameter tracing | defaults `14, 6, 60, 5, 45, 6, 8`; batas masing-masing sesuai source | `TRACE_DEFAULTS`, `normalizeTraceOptions`; diuji dengan normalisasi ekstrem |
| Timeout upstream | 90 detik | `COLOR_TIMEOUT_MS=90000` |
| Input raster | PNG/JPEG/WEBP, maksimal sumber 12 MiB | Magic-byte validation server; `preprocessColor` di browser |
| Preprocessing | 1600px / 2,2MP, retry 960px / 650k piksel, batas blob 2050 KiB, JPEG quality 0.88 | fungsi `preprocessColorAttempt` dipertahankan; tidak menambah engine tracing |
| SVG | periksa XML, tanpa doctype/script/foreignObject, tidak mengganti SVG asli diam-diam | `validateProviderSvg`; sanitasi di `auto-trace-core.ts` |
| Ungroup | hanya flatten grup aman, mempertahankan atribut/transform | `ungroupSvgString` dari source Nexora |
| Respons gagal | tidak ada SVG hasil, tidak ada retry provider otomatis | `runAutoTrace` memberi error, tidak membuat fallback |
| Output wrapper | `provider: 'nexora-server'` | **Sengaja berbeda:** `provider: 'lunar-server'` agar klien Lunar memverifikasi servernya sendiri |

Referensi tes kontrak: `server/tools/auto-trace/nexora-parity.test.ts`, `route.test.ts` dan `src/tools/svg-viewport.test.ts`.

## Audit TypeScript: temuan dan koreksi

1. **Tes backend luput dari strict type-check.** `tsconfig.tools-server.json` mengecualikan `*.test.ts`. Diperbaiki: tes backend sekarang ikut `npx tsc -p tsconfig.tools-server.json`; tipe parameter test HTTP, mock provider, dan proxy ditambahkan.
2. **CSS sanitizer berubah saat migrasi.** Cek `rule instanceof CSSStyleRule` tidak selalu identik dengan `rule.type===1` pada Nexora. Dikembalikan memakai type predicate `isStyleRule()` yang mengecek `rule.type===1` secara runtime.
3. **Pembatalan preprocessing bisa berubah pada beberapa WebView.** Cek `firstError instanceof Error` terlalu sempit dibanding Nexora yang memeriksa `.name==='AbortError'`. Diganti guard `isAbortError(unknown)` agar mempertahankan perilaku tanpa memakai `any`.
4. **Unchecked casts di route provider.** Sebelumnya memakai `body!.image as string` setelah validator terpisah. Kini payload yang lolos validasi dibawa lewat discriminated union; error provider dibaca dengan guard pada nilai `unknown`.
5. **Respons JSON provider dianggap bertipe tanpa dicek.** Response sekarang dibaca sebagai `unknown`, dengan pengecekan properti sebelum dipakai, mempertahankan penanganan error yang sudah ada.
6. **Payload admin dan perubahan katalog.** Fungsi `validCategory` dan `validTool` sekarang type guard yang juga melakukan pemeriksaan runtime. `requireAdmin` membuktikan keberadaan user sebelum akses ID.
7. **Performa startup VPS.** Semula Node menjalankan `.ts` melalui `--experimental-strip-types`. Sekarang `tsconfig.server-build.json` menyiapkan output ESM sebelum deploy; runtime container menjalankan JS hasil build dengan `node server/index.js`, bukan men-strip TypeScript di setiap startup. Source repository tetap TypeScript.

## Hal yang belum bisa diklaim identik

- **Tidak 100% UI identik.** Nexora punya `analyzeSvg` dan alur UI tambahan yang tidak otomatis ikut hanya karena fungsi inti dipindah; Lunar memakai React studio yang berbeda. **Kontrak tracing inti** dipertahankan, bukan seluruh halaman Nexora disalin.
- **Rendering viewport bukan source Nexora** (asal Vectowasm). Zoom hingga 1000× ada, tetapi perbandingan screenshot aktual, gesture sentuh fisik, FPS, dan penggunaan memori Android belum dilakukan.
- **Belum ada tes provider langsung** atau verifikasi pixel/kurva pada SVG nyata fixture A–F Nexora di browser Lunar. Tes upstream adalah mock, dan kesetaraan visual hasil dunia nyata **belum diverifikasi**.
- Tidak ada benchmark kinerja terukur sebelum/sesudah. Perubahan TypeScript sendiri bukan otomatis bukti FPS/latensi sama; kompilasi sebelum produksi mengurangi pekerjaan parsing TS saat startup.
- Database Supabase baru belum dijalankan di audit ini; tidak ada SQL/deployment ke VPS.

## Cara validasi sebelum merge

```sh
npm install --no-audit --no-fund
npx tsc -p tsconfig.tools-server.json
npm run build
node --experimental-strip-types --test server/*.test.ts
node --experimental-strip-types --test server/tools/auto-trace/*.test.ts
node --experimental-strip-types --test src/tools/svg-viewport.test.ts
npx tsc -p tsconfig.server-build.json
node --check build-server/index.js
LUNAR_TEST_ENTRY=build-server/index.js node --experimental-strip-types --test server/index.integration.test.ts
docker build -f server/Dockerfile -t lunar-tools-api:parity .
```

**Status:** PR #7 tetap draft sampai seluruh CI terbaru lulus dan pengujian browser/provider aktual tersedia. Merge hanya oleh pemilik repository.
