# Image to PNG

`image-to-png` · converter · offline · kontrak v1

JPG, PNG, WebP hingga 15 MiB, 8 MP, 4096 px per sisi. Worker menerapkan preset foto (65/35/85/0/60/0), grafis, atau konversi saja. Opsi artefak hanya untuk JPEG. Segmentasi 2–64 warna opsional. Keluaran PNG mempertahankan ukuran.

Halaman React di `src/tools/image-to-png/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/features/image-to-png-core.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
