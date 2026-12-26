# Smart Cutout

`smart-cutout` · tools · offline · kontrak v1

Pilih objek pada JPG, PNG, atau WebP dengan maksimal delapan titik tambah
atau kurang. Gunakan tombol panah dan Enter untuk memilih dengan keyboard.
Undo, reset, zoom 1–4×, tepi lembut atau tajam, dan crop opsional tersedia.
Ekspor PNG transparan dan PNG mask hitam putih berasal dari seleksi yang sama.

Worker menggunakan MediaPipe Interactive Segmenter CPU/WASM dengan model
MagicTouch 512 × 512. SDK dan bobot dilayani dari origin Lunar. Model berukuran
6.227.884 byte dan cocok byte-for-byte dengan salinan di kedua referensi serta
unduhan Google. Browser perlu mendukung WebGL 2 dan OffscreenCanvas.
Gambar tidak diunggah. Katalog tetap memeriksa akses tool.

Input dibatasi 20 MiB, 32 MP, dan 8192 px per sisi. Header dibaca sebelum
decode. Mengikuti anggaran referensi, sisi raster inferensi maksimal 640 px
atau 512 px pada perangkat yang melaporkan memori hingga 3 GB. Output maksimal
32 MP atau 12 MP pada perangkat tersebut. Runtime memilih binary SIMD atau
non-SIMD sesuai dukungan browser. Batalkan atau ganti file untuk menghentikan
worker. Pemrosesan gambar awal dibatasi 60 detik, pemilihan dan ekspor 30 detik.

Model dan SDK Apache-2.0. [Model card Google](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MagicTouch.pdf).
Atribusi dan SHA-256 ada di `public/licenses/smart-cutout/NOTICE.txt`.
Perilaku seleksi mengikuti Smart Cutout di
[referensi utama](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa/assets/js/features/smart-cutout.js)
dan [referensi kedua](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b520c55/assets/js/features/smart-cutout.js).
Aplikasi memakai SDK dan model asli tanpa menyalin halaman JavaScript Nexora.
Kontrol zoom mendukung scroll pada kanvas yang diperbesar. Gesture pinch
belum dibawa ke Lunar.

Tes Chromium menyalakan bobot dan binary sungguhan, mengirim titik lewat
UI, membaca dimensi serta alfa PNG, memeriksa mask dan undo, dan
memastikan tidak ada request luar origin atau upload. Uji unit memeriksa
penggabungan dan pemetaan crop. Performa serta peak memory pada perangkat
fisik belum diukur.
