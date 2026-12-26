# Text to Vector

`text-to-vector` · tools · offline · kontrak v1

Konversi teks ke path OpenType di worker. Pilih Noto Sans, Noto Serif Bold,
atau font lokal TTF/OTF hingga 8 MiB. Maksimal 400 karakter dan 12 baris.
Kontrol mencakup layer per karakter atau kata, font size, jarak huruf,
margin, isi dan stroke, FPS, serta durasi. Gambar dipusatkan dalam kanvas
1080 × 1080 dan dikecilkan proporsional jika tidak muat pada margin.
Ekspor SVG dan XML menggunakan geometri path, dengan kontur lubang dan
stroke native diekspor melalui engine SVG → Alight XML yang sama.

Rute mengikuti akses katalog Lunar. Worker berhenti saat konversi
dibatalkan, halaman ditutup, atau mencapai 30 detik. Font bawaan dilayani
dari origin Lunar dan file font lokal tidak diunggah. Font koleksi,
WOFF, glyph yang tidak tersedia, serta geometri yang tidak bisa
diterjemahkan dengan aman oleh engine Alight akan memberi pesan error.
Cakupan shaping mengikuti OpenType.js 2.0.2 dan font yang dipilih.

[Worker Text to Vector Nexora](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/workers/nexora-vector-worker.js)
menjadi referensi perilaku ekspor. Implementasi Lunar independen tanpa
kode worker, preset, dan paket font Nexora. Dua font Noto menggunakan
lisensi SIL OFL 1.1, bersumber dari aset yang sudah diberi atribusi dalam
[Text Match Cut Nexora](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/text-match-cut/fonts/LICENSE.txt).
OpenType.js memakai MIT. Salinan lisensi ada di `public/licenses/text-to-vector/`.

Unit test memeriksa pembacaan font, font malformed, kontur, karakter
yang hilang, serta stroke. Tes Chromium memakai font Noto asli dan
memeriksa SVG/XML hasil unduhan. Import perangkat Alight belum diuji.
