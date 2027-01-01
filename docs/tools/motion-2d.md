# Motion 2D

`motion-2d` · tools · offline · kontrak v1

Impor ZIP berisi PNG berlayer dengan manifest PSD to ZIP, ZIP PNG sejajar,
atau beberapa PNG. Manifest mempertahankan posisi crop, urutan, opasitas dan
visibilitas. Engine memindai alfa untuk menyusun landasan rig. Pengguna dapat
mengubah jenis dan visibilitas layer, pivot, ikatan, tulang anak, sendi, mata dan
target IK pergelangan. Preset Santai, Angin, Kuat dan Tenang serta gerak per bagian
mengikuti sumber. Slider Gerak berlaku pada pratinjau tanpa impor ulang.
Posisi titik bisa diubah lewat drag atau dengan kontrol keyboard. Pratinjau
mengikuti drag sebelum dilepas. Geser area kosong untuk pan, cubit untuk zoom,
atau gunakan roda mouse. Kontrol pembesaran juga tersedia melalui tombol.
Ketuk artwork untuk memilih layer di bawah titik. Pemilih **Layer aktif**
menampilkan thumbnail, jenis, dan status visibilitas. Cari berdasarkan nama
atau jenis, lalu pilih layer untuk mengedit rig. Urutan layer bisa diubah
dengan Majukan atau Mundurkan layer. Perubahan rig dapat diurungkan dan
diulangi hingga 50 langkah, dengan satu langkah untuk setiap drag.

Simpan rig mengunduh JSON v1 kompatibel dengan sumber. Muat rig memeriksa
fingerprint nama dan batas layer aset, ID, tipe layer, rentang titik, serta
graf tulang tanpa siklus. JSON dibatasi 1 MiB. Rig memuat urutan, binding,
titik, dan pilihan gerak per bagian. Berkas ini tidak memuat piksel atau
pengaturan ekspor. Impor rig menjadi satu langkah riwayat. Asisten lokal
menyarankan role dan ikatan dari kontur layer serta menandai landmark yang
masih diperkirakan. Pengguna dapat menerapkan saran, fokus ke titik leher,
dada, dan pinggul, atau pasang ulang lengan lewat tiga ketukan bahu → siku →
pergelangan. Ketiga titik dicatat sebagai satu langkah riwayat.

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
dan ekspor. Buffer preview mengikuti viewport dan dibatasi 2048 px. Pada layar kecil dan dokumen besar, anggaran Asu mengurangi densitas buffer saat playback di bawah 29 FPS, lalu memulihkannya setelah lima interval di atas 54 FPS. Pengeditan manual dan ekspor tidak mengikuti anggaran playback. Render
pratinjau mengikuti batas 60 FPS Asu pada layar dengan refresh rate tinggi.
Panel **Kinerja pratinjau** mengukur sepuluh detik playback dan mengunduh
JSON dengan FPS aktual, interval frame, waktu pengiriman render CPU,
perubahan dimensi buffer, ukuran viewport, dan estimasi tekstur/mesh.
Pengukuran menggunakan renderer normal tanpa sinkronisasi GPU paksa.
Jeda, pengeditan, pergantian halaman, dan ekspor menghentikan pengukuran.
Pemindaian memakai strip alfa dan satu bitmap per iterasi; ekspor memakai
kanvas terpisah dengan resolusi dokumen atau batas 2048/1080 px. Semua gambar
dan file jadi tetap di browser. Untuk ZIP manifest, entri PNG diperiksa CRC
dan dimensi sebelum decode.

Ekspor menyediakan 4–6 detik dan 30/60 FPS. Mode frame tetap mencakup WebM VP8
mendukung alfa, MP4 AVC mendukung warna solid atau chroma green, dan urutan
PNG mendukung transparansi hingga 128 MiB per arsip. WebM dan MP4 memerlukan
dukungan WebCodecs/codec pada browser. Format Video kompatibel mengikuti
pilihan AVC/WebM MediaRecorder pada browser dan memakai latar solid atau
chroma. Jumlah frame aktual mengikuti kecepatan perekaman perangkat. Tombol
Batalkan menghentikan pekerjaan di batas layer atau frame berikutnya dan
menghentikan track saat membatalkan perekaman. Gagal memuat berkas baru
mempertahankan proyek yang sedang dibuka.
Jika pemeriksaan akses masih menunggu jaringan, **Batalkan** langsung membuka
kembali kontrol. Respons pemeriksaan lama diabaikan. Setiap percobaan baru
tetap memeriksa akses sebelum memproses file.

Tes unit meliputi IK, siklus rambut, blink, manifest, serta jadwal frame. Tes
Chromium meliputi ZIP sintetis dengan tujuh layer, perubahan target IK,
urutan layer, undo/redo, simpan/muat rig, validasi file rusak, pan/pinch lewat
emulasi sentuh, ekspor 120 PNG, dan MediaRecorder ketika WebCodecs dimatikan.
Regresi pembatalan menahan respons pemeriksaan akses saat impor ZIP hasil
Anime Layer Splitter dan saat ekspor. Percobaan berikutnya diuji sampai ZIP
urutan PNG berhasil diunduh.
Uji build menghasilkan WebM 960 × 1080 dengan 120 frame, 30 FPS dan durasi
empat detik dari arsip 1120 × 1260. Ponsel fisik, Safari/Firefox, pengukuran
performa perangkat, dan impor langsung di editor pihak ketiga belum diuji.

Preset Head Pop tidak ditemukan pada engine rujukan.

## Revisi workspace mengikuti Asu

**A. Cakupan.** Workspace Motion 2D diselaraskan dengan aplikasi Asu pada
[commit `b4b14f4`](https://github.com/akidwush/Asu-memek-work-bangsat/tree/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/assets/apps/nexora-motion-2d).
Baseline Lunar `aa28044` menampilkan formulir panjang di bawah kanvas, sehingga
pengaturan dan tampilan tidak bisa dilihat bersamaan di HP.

**B. Implementasi.** Header memuat ganti file dan ekspor. Mode Otomatis, Per
bagian, serta Manual berada di atas kanvas. Kontrol waktu, play/pause dan
latar berada di bawahnya. Panel Gerak, Layer, Rig dan Video duduk di kanan
pada desktop dan landscape lebar. Pada HP portrait, panel dapat diciutkan,
dibuka, atau diperbesar dengan drag, tap, dan tombol panah. Tinggi panel
sedang menyesuaikan viewport pendek. Susunan, label, dan kontrol memakai warna
serta ikon Lunar. Default ekspor, ukuran target sentuh, navigasi kembali,
kolom aksesibel, dan pesan pembatalan mengikuti Lunar. Pengaturan transparansi
ekspor memiliki satu kontrol pada tab Video, sedangkan dialog Latar mengatur
tampilan kanvas serta warna yang digunakan untuk video berlatar solid.

**C–D. Struktur.** `WorkspacePanel.tsx` menangani panel dan navigasi.
`MotionStage.tsx` memisahkan viewport, batas fit gambar, zoom, dan koordinat
pointer serta menampilkan panduan rig. `ToolPage.tsx` menghubungkan kontrol
Asu dengan model rig, history, dan engine Lunar. `LayerPicker.tsx` memakai
thumbnail yang sama dengan panel layer. `styles.css` hanya menerapkan layout
dan tema pada rute ini. `tests/local-browser.spec.ts` memeriksa workspace
dan menjalankan regresi engine lewat alur UI baru. Engine render, muxer, dan
kontrak ZIP/rig tetap digunakan dari port TypeScript Lunar.

**E. Data.** Tidak ada perubahan database, SQL, registry, akses Member/VIP
atau provider. Pemeriksaan akses tetap dijalankan melalui katalog Lunar.

**F–G. Verifikasi.** Tes mencakup layout pada 320/360/390/412 px, landscape
844 px, desktop 1440 px, panel yang digeser atau dioperasikan lewat keyboard,
latar, pola gerak, pin bahu, drag titik, pinch/pan, impor ZIP/rig, ekspor
transparan, media kompatibel, dan pembatalan pemeriksaan akses. Chromium
menggunakan fixture PNG berlayer dan respons akses uji. Hasil foto workspace
390 dan 1440 px tersedia sebagai `motion-2d-asu-workspace-*.png` pada
artefak `lunar-browser-screenshots` dari workflow PR. HP fisik dan
Safari belum diuji.

**H. Rilis.** Perubahan diajukan melalui branch
`fix/motion-2d-asu-workspace`; tautan build dan screenshot ada pada PR.
