# Anime Layer Splitter

`anime-layer-splitter` · tools · offline · kontrak v1

Worker membaca PSD RGB 8-bit sampai 64 MiB, 4096 px, 100 layer. RAW, RLE, ZIP dan prediksi ZIP. Pilih layer raster dan potong sesuai batas layer atau gunakan kanvas asli. Ekspor PNG dan manifest JSON dalam ZIP, batas data PNG 96 MiB. Efek dan mask kompleks tidak dirender.

Pemulihan parsial mengikuti [referensi utama d7ebeee](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeee/docs/psd-to-zip/recovery.md).
Kesalahan pada metadata yang dibatasi ukuran record, kompresi channel, atau
ujung data PSD tidak membuang layer yang offset dan pikselnya masih valid.
Parser berhenti jika tabel metadata tidak lengkap. Jika descriptor melampaui
batas section, offset channel berikutnya dianggap tidak diketahui. Tidak ada
tebakan untuk mengisi channel raster yang hilang. Mask dasar dengan posisi
relatif diterapkan terhadap batas layer.

Tool menampilkan layer yang gagal beserta sebabnya. ZIP yang dipulihkan
menyimpan manifest lama, PNG layer valid, `extraction-report.json` dan
`extraction-report.txt`. Nama dan lokasi PNG pada manifest tetap kompatibel
dengan arsip Lunar sebelumnya. Motion 2D dapat mengimpor ZIP dan memakai
visibilitas serta posisi dari manifest. Pengujian mencakup RAW, RLE, ZIP,
prediksi ZIP, metadata rusak, descriptor keluar section dan file terpotong.
Impor 16/32-bit dan ZIP to HD melalui Vector Ink belum tersedia dari tool ini.

Halaman React di `src/tools/anime-layer-splitter/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber Asu-memek-work-bangsat](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d84a73787b454e8cbfa9d426d817de77e8bd1188/assets/js/features/anime-layer-splitter.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
