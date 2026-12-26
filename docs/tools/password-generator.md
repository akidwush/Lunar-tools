# Password Generator

`password-generator` · tools · offline · kontrak v1

Panjang 8–32 karakter, default 14. Web Crypto dengan rejection sampling sesuai nxSecureRandomString. Tanpa penyimpanan. Gagal tertutup jika randomness aman tidak tersedia.

Halaman React di `src/tools/password-generator/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/core/app.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
