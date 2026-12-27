# Anime Layer Splitter

ID `anime-layer-splitter`. Pemrosesan worker lokal. Kategori Tools, akses awal Member dan status awal nonaktif.

Dukungan PSD RGB 16-bit mengikuti perilaku Asu `d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f`. Pembaca Lunar menangani data layer biasa dan blok `Lr16`, kompresi RAW, PackBits, ZIP dan ZIP prediction. Encoder mempertahankan sampel RGB dan alpha sebagai PNG 16-bit, termasuk hasil penerapan mask raster yang didukung. Ekspor 8-bit memakai jalur yang sama dengan sebelumnya.

ZIP mempertahankan manifest v2, posisi, urutan, profil ICC yang valid, serta laporan pemulihan. `depth` mencatat kedalaman PNG. Thumbnail dan pratinjau Motion 2D berjalan melalui canvas browser. Presisi arsip PSD to ZIP dapat diverifikasi dari IHDR dan sampel RGBA PNG. PSD float 32-bit menampilkan peringatan sebelum ekspor.

Batas input 64 MiB, sisi 4096 piksel dan 100 layer. Anggaran data mentah untuk PSD 16-bit diperhitungkan berdasarkan dua byte per sampel. Ekspor ZIP maksimal 96 MiB.
