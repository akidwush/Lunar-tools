# Remove BG

`remove-bg` · tools · offline · kontrak v1

JPG, PNG, dan WebP statis hingga 15 MiB, 16 MP, dan 8192 px per sisi. Worker
memeriksa dimensi pada header sebelum decoding dan memeriksa ulang dimensi
hasil decode. **Perkecil ke 3 MP dan hapus latar** memproses sumber di atas 3 MP
dengan rasio dan orientasi sumber. Gambar hingga 3 MP memakai dimensi sumber.
U²-NetP menerima tensor RGB NCHW 320 × 320. Mask yang dinormalisasi di-resample
ke dimensi kerja dan dikalikan dengan alpha sumber. Ekspor PNG dan mode
perbandingan memakai dimensi kerja yang sama.

`src/tools/remove-bg/` memuat ONNX Runtime Web 1.22.0 dalam worker WASM
single-threaded. Aplikasi menyajikan model, runtime, dan WASM dari origin Lunar.
Pembukaan tool memerlukan pemeriksaan akses katalog yang sudah ada. Chrome
dapat melanjutkan inferensi tanpa koneksi selama worker dan aset sudah dimuat.
Tidak ada upload gambar atau API pemrosesan. Pemrosesan dibatalkan dengan
menghentikan worker ketika pengguna memilih Batalkan, mengganti input aktif,
berpindah halaman, atau mencapai batas 75 detik.

Tombol **Buka editor latar** tersedia setelah pemeriksaan akses editor berhasil.
Tombol memindahkan sumber kerja dan PNG melalui transfer sekali pakai di memori
yang kedaluwarsa setelah 60 detik. Untuk sumber di atas 3 MP, editor menerima
salinan PNG yang sudah diperkecil agar dimensinya cocok dengan hasil. Rute
editor memeriksa ulang aksesnya dan memulai kanvas dengan PNG hasil. Kuas
pulihkan memakai piksel sumber kerja. Reset memakai matte awal. PNG tetap
dapat diunduh ketika editor tidak tersedia.

## Model dan sumber

Referensi fitur [Nexora Remove Background](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/features/remove-background-v4.js).
Model U²-NetP 4.36 MiB berasal dari distribusi yang dijelaskan dalam
[audit runtime Nexora](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/docs/AI_IMAGE_EXPERIMENTAL.md).
Bobot ONNX cocok dengan SHA-256 yang dicatat di `public/licenses/u2netp/NOTICE.txt`.
Pemberitahuan Apache-2.0 dan MIT tersedia di `public/licenses/`.
Hasil U²-NetP dan model IMG.LY perlu dibandingkan sebelum menyatakan kesetaraan
kualitas. Penilaian lintas perangkat masih terbuka.

Kontrak mode online yang belum diaktifkan akan memerlukan API Lunar
same-origin, otorisasi katalog server, provider yang disetujui, upload eksplisit
dan respons PNG. PR ini mendaftarkan kemampuan offline saja. Tidak ada
endpoint, tombol, konfigurasi, atau permintaan live Vector Ink baru.

## Pengujian

`src/tools/remove-bg/raster.test.ts` memeriksa dimensi, MIME, anggaran piksel,
skala, dan tensor. `tests/local-browser.spec.ts` menjalankan WASM dan bobot asli
di Chromium, memeriksa alfa PNG unduhan, inferensi kedua tanpa koneksi,
serta pemulihan piksel dan undo di editor. JPEG sintetis 4032 × 3024 dengan
orientasi EXIF 6 juga diuji hingga ekspor PNG potret 1500 × 2000 dan pemulihan
piksel di editor. Browser juga menguji unduhan PNG saat API menolak akses editor.
