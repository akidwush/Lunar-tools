# Editor latar

`remove-bg-editor` · tools · offline · kontrak v1

Editor manual untuk raster hingga 3 MP, 15 MiB. Worker memulai mask dari alpha asli, toleransi warna 20, diameter kuas 24 px, kekerasan 80%. Hapus, pulihkan, rapikan 1–3 px, undo/redo dan ekspor PNG. Editor juga menerima PNG hasil Remove BG beserta raster sumber melalui transfer memori sekali pakai. Kuas pulihkan mempertahankan referensi ke sumber dan reset mengembalikan mask awal.

Tombol zoom dan Sesuaikan canvas mengatur tampilan. Aktifkan Geser kanvas untuk menggeser dengan satu jari atau memperbesar dengan dua jari. Pilih alat lagi untuk kembali mengedit pada posisi zoom yang sama. Ekspor PNG memakai dimensi raster asli.

Halaman React di `src/tools/remove-bg-editor/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/features/remove-bg-refine-core.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
