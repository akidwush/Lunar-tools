# Auto PDF

`text-to-pdf` · converter · offline · kontrak v1

Worker memakai text-to-pdf-layout dan pdf-lib 1.17.1. 1–5 bagian, maksimal 80.000 karakter per isi dan 220.000 total. A5, Helvetica 11 pt, spasi 1,5, margin 42 pt. Pratinjau dan unduhan PDF dengan nomor halaman. Karakter di luar WinAnsi menghasilkan pesan kesalahan.

Halaman React di `src/tools/text-to-pdf/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/workers/text-to-pdf-engine.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
