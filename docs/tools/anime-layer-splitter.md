# Anime Layer Splitter

ID `anime-layer-splitter`. Pemrosesan worker lokal. Kategori Tools, akses awal Member dan status awal nonaktif.

Dukungan PSD RGB 16-bit mengikuti perilaku Asu `d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f`. Pembaca Lunar menangani data layer biasa dan blok `Lr16`, kompresi RAW, PackBits, ZIP dan ZIP prediction. Encoder mempertahankan sampel RGB dan alpha sebagai PNG 16-bit, termasuk hasil penerapan mask raster yang didukung. Ekspor 8-bit memakai jalur yang sama dengan sebelumnya.

ZIP mempertahankan manifest v2, posisi, urutan, profil ICC yang valid, serta laporan pemulihan. `depth` mencatat kedalaman PNG. Thumbnail dan pratinjau Motion 2D berjalan melalui canvas browser. Presisi arsip PSD to ZIP dapat diverifikasi dari IHDR dan sampel RGBA PNG. PSD float 32-bit menampilkan peringatan sebelum ekspor.

Batas input 64 MiB, sisi 4096 piksel dan 100 layer. Anggaran data mentah untuk PSD 16-bit diperhitungkan berdasarkan dua byte per sampel. Ekspor ZIP maksimal 96 MiB.

Port lanjutan dari [Asu b4b14f4](https://github.com/akidwush/Asu-memek-work-bangsat/commit/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f) menyimpan salinan PSD yang dipakai untuk preview. Worker mentransfer buffer yang sudah dipakai setelah thumbnail selesai. Ekspor berikutnya membaca snapshot itu, termasuk saat akses file asal ditarik oleh penyedia dokumen. Snapshot dilepas ketika file dihapus, diganti atau halaman ditutup. Jalur tanpa Worker tetap memakai batas 8 MiB.

Saat pilihan kosong, aksi utama memulihkan seluruh layer yang dapat diproses. Mengubah pilihan atau mode ukuran melepas ZIP lama. Pengujian Chromium memakai PSD 22 layer dari picker, melepas file asal setelah preview, memulihkan pilihan, dan memeriksa PNG pada ZIP kanvas asli maupun batas layer. Pengujian Android fisik dan penyedia dokumen Android belum dilakukan.

Pratinjau komposit memakai thumbnail worker, posisi, urutan, opasitas, dan visibilitas layer. Sisi canvas internal dibatasi 512 piksel. Kontrol zoom, fit, dan geser memakai komponen bersama Lunar. Mengubah visibilitas preview tidak mengubah pilihan ekspor atau byte PNG. Komposit ini tidak menggantikan implementasi blend mode Photoshop atau editor HD donor.
