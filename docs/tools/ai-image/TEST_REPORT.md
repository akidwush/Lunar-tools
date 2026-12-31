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
