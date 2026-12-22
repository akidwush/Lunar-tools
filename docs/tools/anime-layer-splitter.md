# Anime Layer Splitter

`anime-layer-splitter` · tools · offline · kontrak v1

Worker membaca PSD RGB 8-bit sampai 64 MiB, 4096 px, 100 layer. RAW, RLE, ZIP dan prediksi ZIP. Pilih layer raster dan potong sesuai batas layer atau gunakan kanvas asli. Ekspor PNG dan manifest JSON dalam ZIP, batas data PNG 96 MiB. Efek dan mask kompleks tidak dirender.

Halaman React di `src/tools/anime-layer-splitter/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber Asu-memek-work-bangsat](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d84a73787b454e8cbfa9d426d817de77e8bd1188/assets/js/features/anime-layer-splitter.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
