# Avatar Studio

`avatar-studio` · tools · offline · kontrak v1

Buat avatar berdasarkan seed, lima gaya, ukuran, warna latar, dan radius.
Pratinjau serta ekspor SVG, PNG, dan konfigurasi JSON berjalan di browser.
Konfigurasi versi 1 dapat diimpor kembali melalui file JSON hingga 16 KiB.
Rentang ukuran 64–1024 px dan seed maksimal 80 karakter. Hanya definisi gaya
bawaan yang dimuat.

[Referensi utama](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa/assets/js/features/avatar-studio.js)
dan [referensi kedua](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b520c55/assets/js/features/avatar-studio.js)
memakai DiceBear HTTP API 10.x. Lunar memakai renderer resmi DiceBear
10.7.2 dan definisi 10.6.0 dalam bundle lokal. Lima gaya berlisensi CC0
yaitu Shapes, Initials, Identicon, Lorelei, dan Pixel Art. Gaya lain,
penemuan katalog langsung, pengaturan khusus tiap komponen, serta
ekspor JPG/WebP/AVIF dari API belum tersedia di Lunar.
[Lisensi gaya](https://www.dicebear.com/licenses/).

Aplikasi memakai registry Lunar. Render SVG dijalankan oleh library
DiceBear dalam UI, dan Canvas browser membuat PNG. Seed serta file
konfigurasi tetap di perangkat. File JSON yang salah dapat ditolak
tanpa mengubah konfigurasi yang aktif. Tes unit mencakup validasi dan
seed deterministik. Tes Chromium memeriksa unduhan PNG beserta dimensi
dan impor konfigurasi. Performa lintas perangkat belum diukur.
