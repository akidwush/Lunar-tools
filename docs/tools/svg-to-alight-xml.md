# SVG → Alight XML

`svg-to-alight-xml` · converter · offline · kontrak v1

Pilih SVG UTF-8 hingga 2 MiB. Worker melakukan parsing, validasi, transformasi
geometri, pembuatan preview SVG dan serialisasi XML Alight Motion 5.0.273
Android (ff106). Batas 4.000 layer, 12.000 elemen, dan kedalaman 40.
Worker yang sudah dimuat dipakai ulang untuk konversi berikutnya. Proses
aktif berhenti saat dibatalkan, input diganti, halaman ditutup, atau
konversi mencapai 30 detik. Tidak ada API atau upload.

Atur nama proyek, kanvas 1–4096 px per sisi, FPS 1–240, durasi 100–600.000 ms,
seleksi dan nama layer, serta grup SVG. Ukuran awal berasal dari SVG atau
viewBox, dengan fallback 300 × 150 px. Default 30 FPS dan 2 detik.
Preview dibangun dari geometri hasil. Unduhan dinonaktifkan saat pengaturan
berubah sampai pengguna menekan **Buat XML**.

| Mode | Perilaku |
| --- | --- |
| Maximum Fidelity | Pertahankan urutan paint, path, transformasi, alfa, grup dan paint yang dapat dibuat dalam XML. Lubang pada kontur bersarang diekspor sebagai kontur native dengan pengecualian. |
| Color Groups | Kelompokkan bentuk solid opak sewarna jika pengelompokan aman terhadap overlap dan z-order. Pisahkan grup warna yang sama bila pemindahan layer dapat mengubah tampilan. Layer sumber di dalam grup tetap dapat diedit. |
| Small Patch Cleanup | Hapus patch fill yang terisolasi dan kotaknya berada dalam ambang luas kanvas 0–0,25% (default 0,01%). Lubang, stroke, gradien dan patch yang bersinggungan dipertahankan. |

## Cakupan SVG

Mendukung bentuk dasar, path, grup, transformasi, penggunaan lokal terhadap
bentuk dan grup, warna CSS, style inline dan selector dasar, stroke seragam,
gradien dua stop yang representabel, dan clipPath satu bentuk dalam satuan
userSpaceOnUse. Mode datar menjaga grup yang diperlukan untuk opacity/clip.
Konten aktif dan sumber eksternal ditolak. SVG dengan teks, mask/filter,
stroke dash, fitur CSS kompleks, gradien multi-stop, atau kontur berpotongan
yang tidak dapat dipetakan dengan aman memberi pesan kegagalan. Ubah fitur
tersebut menjadi path bila memungkinkan.

## Sumber dan pengujian

Implementasi TypeScript independen di `src/tools/svg-to-alight-xml/`.
[Engine Nexora](https://github.com/akidwush/dika-nexora-ganteng/tree/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/lib/svgtoxml-engine)
menjadi referensi kontrak profil XML dan nama mode. Kode engine referensi
dan Vecto tidak dibundel. Runtime memakai parser XML yang sudah tersedia,
svgpath 2.6.0 dan color-string 1.9.1. Lisensi pendukung tersedia di
`public/licenses/svg/`.

Fixture unit dan browser memeriksa struktur scene, transformasi, paint,
lubang, z-order, ambang patch, pemilihan layer, dan unduhan. Keluaran
juga diperiksa terhadap validator referensi Nexora. Import fisik di
Alight Motion serta kesetaraan piksel pada seluruh korpus referensi masih
belum diverifikasi.
