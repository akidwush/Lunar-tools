# Pengujian Lunar AI Image

```sh
node --experimental-strip-types --test src/tools/ai-image/tests/*.test.ts server/tools/registry-validator.test.ts
npx tsc --noEmit
npm run build
npx playwright test tests/ai-image-browser.spec.ts
```

Jalankan Vite pada port 5173 untuk Playwright. Core checks juga menjalankan server build, integrasi HTTP terhadap build server, Docker dan pemindaian keamanan. Auto Trace browser checks menjalankan suite regresi katalog, workspace, LIFE, dan Lunar AI Image.

Tes kontrak memakai fixture untuk SDK, discovery, recovery, penyimpanan sementara dan jaringan. Chromium memakai Puter simulasi, raster valid dan download nyata dari browser. Tes integrasi server memeriksa akses dan status publik sebelum dan sesudah registrasi/aktivasi dalam fixture, tanpa menulis Supabase. Artefak Chromium berisi tampilan 390 dan 1440 px saat langkah screenshot lulus. Status akhir dan tautan run tersedia di PR.

Pada pengerjaan awal, 19 tes kontrak dan registry lulus. Pemeriksaan awal menemukan masalah tipe loader dan rangkaian Chromium terhenti saat disk Cloud penuh. Commit ini memperbaiki tipe loader dan memakai GitHub Actions untuk verifikasi checkout yang sudah disinkronkan dengan main. Sign-in live Puter, production, HP fisik, dan inference live belum diuji. Dokumentasi SDK menyatakan test mode tersedia tanpa kredit. SDK tetap memerlukan sesi Puter, jadi test mode autentik belum dijalankan.

## Regresi hasil 24–32 MiB

Audit terhadap main `cf6edcc` mereproduksi penolakan hasil PNG 25 MiB, JPEG 28 MiB, dan WebP 32 MiB pada [review PR #57](https://github.com/akidwush/Lunar-tools/pull/57#discussion_r5106576481). Ketiga file sintetis lolos decode Sharp. Sebelum perbaikan, parser bersama berhenti pada batas file LIFE 24 MiB sehingga AI Image kehilangan dimensi dan menampilkan pesan format tidak valid pada ketiganya.

AI Image sekarang memberikan batas yang sudah diperiksa kepada parser bersama. Validasi hasil tetap dibatasi 32 MiB dan setiap referensi tetap dibatasi 15 MiB. LIFE tetap memakai batas file default 24 MiB. Batas per segmen metadata, dimensi, format dan estimasi memori tetap berlaku.

Fixture menggunakan chunk ancillary ber-CRC pada PNG, segmen komentar pada JPEG, dan chunk RIFF berukuran valid pada WebP. Chromium membuka tool dari katalog, menerima Blob dari mock Puter, mendecode preview, dan mengunduh byte asli untuk ketiga format. Tes juga memeriksa penolakan di atas 32 MiB dan dimensi berlebih sebelum decode, pembatasan referensi, serta penghapusan file sementara Puter pada hasil valid dan pada kegagalan validasi.

Verifikasi lokal mencakup 53 tes unit/regresi AI Image, LIFE dan registry, 16 tes integrasi HTTP dari build server, 8 tes Chromium AI Image, pemeriksaan TypeScript aplikasi/server, dan build Vite produksi. Screenshot WebP 32 MiB pada 390 dan 1440 px tersedia di artefak Chromium. Pengujian memakai data sintetis dan autentikasi fixture. Sesi Puter live, kuota provider, dan perangkat fisik belum diuji.
