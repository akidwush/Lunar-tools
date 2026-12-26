# Motion 2D

`motion-2d` · tools · offline · kontrak v1

Impor ZIP berisi PNG berlayer dengan manifest PSD to ZIP, ZIP PNG sejajar,
atau beberapa PNG. Manifest mempertahankan posisi crop, urutan, opasitas dan
visibilitas. Engine memindai alfa untuk menyusun landasan rig. Pengguna dapat
mengubah jenis dan visibilitas layer, pivot, ikatan, tulang anak, sendi, mata dan
target IK pergelangan. Preset Santai, Angin, Kuat dan Tenang serta gerak per bagian
mengikuti sumber. Slider Gerak berlaku pada pratinjau tanpa impor ulang.
Pose dasar dan drag pada kanvas membantu penempatan titik. Kontrol posisi juga
dapat dipakai melalui keyboard.

Port TypeScript mengambil algoritma engine first-party dari
[Asu-memek-work-bangsat d7ebeee](https://github.com/akidwush/Asu-memek-work-bangsat/tree/d7ebeee/assets/apps/nexora-motion-2d)
atas arahan pemilik kedua repositori. File yang dipindahkan memuat renderer
WebGL, mesh berbobot, estimasi sendi, kedip, IK analitik, simulasi rambut
Verlet 60 Hz, pembacaan ZIP, dan muxer WebM/MP4/PNG. Port tidak membawa aset
karakter, kode akses akun Nexora, font atau runtime pihak ketiga. Form Lunar
dan validasi input baru dipisah dari engine. Registry memakai kategori tools,
default Member dan nonaktif. Kebijakan akses katalog Lunar tetap mengatur
tool ini dan dapat dikelola owner setelah review. Impor dan ekspor mengecek
ulang akses dengan GET same-origin sebelum memproses file.

Batas ZIP 257 MiB, data hasil ekstraksi 256 MiB, tiap PNG 72 MiB, maksimal
96 layer dan 4096 px per sisi. Anggaran sebelum crop 256 juta piksel dan
tekstur maksimal 48 juta piksel setelah crop. WebGL diperlukan untuk preview
dan ekspor. Buffer preview mengikuti viewport dan dibatasi 2048 px.
Pemindaian memakai strip alfa dan satu bitmap per iterasi; ekspor memakai
kanvas terpisah dengan resolusi dokumen atau batas 2048/1080 px. Semua gambar
dan file jadi tetap di browser. Untuk ZIP manifest, entri PNG diperiksa CRC
dan dimensi sebelum decode.

Ekspor menyediakan 4–6 detik, 30/60 FPS dan jumlah frame tetap. WebM VP8
mendukung alfa, MP4 AVC mendukung warna solid atau chroma green, dan urutan
PNG mendukung transparansi hingga 128 MiB per arsip. WebM dan MP4 memerlukan
dukungan WebCodecs/codec pada browser. Tombol Batalkan menghentikan pekerjaan
di batas layer atau frame berikutnya. Gagal memuat berkas baru mempertahankan
proyek yang sedang dibuka.

Tes unit meliputi IK, siklus rambut, blink, manifest, serta jadwal frame. Tes
Chromium meliputi ZIP sintetis dengan tujuh layer, perubahan target IK,
preview, dan ekspor 120 PNG. Pengujian lokal dengan FFmpeg memeriksa WebM
dan MP4 pada 30 FPS. Ponsel fisik, Safari/Firefox dan impor video langsung
di editor pihak ketiga belum diverifikasi.

Preset Head Pop tidak ditemukan pada engine rujukan. Port pertama ini
belum membawa penyimpanan/impor rig JSON, urutan layer manual, undo/redo,
pan/pinch, pengukuran performa perangkat, asisten posisi sendi, dan opsi
MediaRecorder kompatibel. Kontrak PNG asli dan output WebCodecs tetap aktif.
