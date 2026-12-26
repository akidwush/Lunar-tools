# Placeholder Studio

`placeholder-studio` · tools · offline · kontrak v1

Renderer Classic lokal, 10–4000 px per sisi, awal 1280 × 720. SVG atau raster PNG/JPEG/WebP 1–3× hingga 32 MP. Teks hingga delapan baris. Font mengikuti ketersediaan perangkat. JPEG tidak menerima transparansi. Prompt eksternal dan riwayat tidak termasuk.

Halaman React di `src/tools/placeholder-studio/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber Asu-memek-work-bangsat](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d84a73787b454e8cbfa9d426d817de77e8bd1188/assets/js/features/placeholder-studio.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
