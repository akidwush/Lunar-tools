# BMKG Indonesia

`bmkg` · tools · online · kontrak v1

POST /api/tools/bmkg/execute menerima JSON hingga 1024 byte dengan section latest (default), recent, felt, alerts atau weather. Weather perlu adm4 dalam format XX.XX.XX.XXXX. Kode sukses disimpan di browser. Hasil JSON memuat data dan atribusi BMKG. Cache gempa 60 detik, cuaca 10 menit dan peringatan 2 menit. Timeout 9 detik. Maksimal 60 permintaan per menit/IP dan 60 panggilan upstream per proses per menit, isi hingga 2 MiB. Pengalihan terbatas ke tujuan resmi yang ditentukan. Kode INVALID_ADM4, BMKG_TIMEOUT, BMKG_RATE_LIMITED, BMKG_UPSTREAM_ERROR. Pembatalan terakhir menghentikan permintaan bersama.

Halaman React di `src/tools/bmkg/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Otorisasi eksekusi dan maintenance melalui handler Lunar sebelum server/tools/bmkg/.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/lib/bmkg-open-data.js). Izin redistribusi publik belum diverifikasi. Pengujian di `server/tools/bmkg/route.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
