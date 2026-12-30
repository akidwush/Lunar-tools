# Perbaikan hasil Vector Ink

## Penyebab dan lingkup

Basis main `9537318`. Screenshot HD4 memperlihatkan input JPEG 736 × 1104 dan pesan “Hasil terlalu besar”. Pesan lama berasal dari `HD4_OUTPUT_LIMIT`. Pada 4×, hasilnya 2944 × 4416 atau 13.000.704 piksel. Batas transfer hasil JSON 3.000.000 byte bisa menolak gambar tersebut walaupun batas piksel belum tercapai.

Screenshot Remove BG memperlihatkan mode online dinonaktifkan dan “Vector Ink belum aktif di server ini”. UI lama menyatukan beberapa pemeriksaan konfigurasi menjadi satu pesan. Screenshot tidak memperlihatkan nilai yang dibaca instance Production.

## Perbaikan

- Permintaan HD4 dan Remove BG dari workspace dapat memilih respons raster biner melalui header Accept. Backend mengirim hasil bertahap dengan backpressure, pembatalan, dan anggaran transfer terbatas. Klien menerima Blob untuk ditampilkan dan diunduh. Kontrak JSON sebelumnya tetap didukung dengan batas 3 MB.
- HD4 mempertahankan bytes dan dimensi hasil provider, hingga 16.777.216 piksel dan 24 MiB pada jalur raster. Remove BG online mempertahankan PNG transparan dengan piksel dan dimensi yang sudah divalidasi, hingga 14 MiB. Mode AI Lokal, pemilihan sumber dan transfer ke Editor Latar tetap melalui jalur existing.
- Status Remove BG online membedakan flag izin yang tidak terbaca, token tidak ada, UID tidak ada, kredensial berformat salah, dan URL invalid. Respons kemampuan mengembalikan kategori kesalahan saja. Nilai token dan UID tetap di server. Izin akses, batas panggilan provider, API autentikasi, katalog dan database tidak diubah.

## Bukti dan batas pengujian

- Tes HTTP loopback pada fixture JPEG 736 × 1104 dan PNG 2944 × 4416 berukuran lebih dari 4,5 MB mereproduksi penolakan 3 MB di kontrak JSON. Jalur biner meneruskan bytes hasil provider yang ditiru secara identik. Tes yang sama memeriksa masker Remove BG lebih dari 3 MB, kecocokan piksel RGBA, penolakan guest, dan diagnosis token/UID.
- TypeScript aplikasi dan server, production build Vite, pemeriksaan keamanan dist, 49 tes yang terkait tool dan 15 integrasi HTTP lulus. Empat alur Chromium lokal lulus, termasuk unduhan HD4, pemulihan setelah mengubah respons konfigurasi, Remove BG online dengan fixture, dan inferensi AI Lokal nyata beserta transfer ke Editor Latar. Browser test hanya mengizinkan alamat loopback.
- Bukti screenshot hasil Chromium di folder bukti lokal `/workspace/lunar-provider-offline-audit/delivery-browser-artifacts/local`. Fixture tidak memakai gambar pribadi pengguna.
- Patch berada di branch lokal `fix/vector-ink-result-delivery`. Tidak ada akses Vercel, provider atau internet. Tidak ada push, deployment, perubahan environment, atau migrasi. Pengiriman hasil besar melewati runtime dan alias Production Vercel serta kredensial Remove BG yang benar-benar dibaca deployment masih perlu diverifikasi pada sesi terotorisasi.
