# Morse Code

`morse` · converter · offline · kontrak v1

Konversi A–Z dan 0–9, spasi menjadi garis miring, karakter lain menjadi tanda tanya. Batas antarmuka 2.000 karakter. Audio sinus 620 Hz dengan lima kecepatan, default 3. Hentikan atau ganti input untuk menutup AudioContext.

Halaman React di `src/tools/morse/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/core/app.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
