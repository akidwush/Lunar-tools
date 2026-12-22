# QR Generator

`qr-generator` · tools · offline · kontrak v1

Enam jenis payload UTF-8 hingga 2.000 byte. qrcode-generator 2.0.4, koreksi M, kontras minimal 4,5, quiet zone empat modul. Ekspor SVG/PNG 512, 1024 (default), atau 2048 px. Input kosong, kontras rendah, dan URL berisi kredensial ditolak.

Halaman React di `src/tools/qr-generator/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/lib/qr-generator-engine.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
