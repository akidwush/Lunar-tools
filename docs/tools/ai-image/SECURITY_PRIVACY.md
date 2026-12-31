# Keamanan dan privasi

Lunar mengecek sesi dan akses workspace. Engine memeriksa akses lagi sebelum generasi, Buat lagi dan percobaan pengganti. Puter mengatur autentikasi serta penagihan akun sendiri. Pemeriksaan Lunar mengontrol UI dan aksi aplikasi, sedangkan layanan pihak ketiga memiliki otorisasi tersendiri.

Unggahan divalidasi lewat magic bytes, dimensi dan decode. Batas per referensi 15 MiB, total 32 MiB, hasil 32 MiB, sisi 8.192 piksel dan 16.777.216 piksel, dengan perkiraan beban lokal maksimum 192 MiB. Decoder browser menentukan kemampuan HEIC/AVIF. Normalisasi beberapa format ke WebP mempertahankan dimensi. Object URL dicabut saat sumber berubah atau dilepas.

Puter menerima prompt dan referensi langsung. Credential Lunar tidak disertakan. Aplikasi tidak menyimpan password, token provider, gambar, atau prompt ke Supabase maupun storage buatan Lunar. SDK resmi dapat melakukan penyimpanan sementara sesuai kebijakan Puter. Jalur FS membutuhkan akun yang sama saat penghapusan. Jika akun berubah, file mungkin perlu ditinjau oleh pemilik akun Puter.

URL hasil dibatasi ke bentuk raster yang didukung, Blob URL asal yang sama, atau HTTPS publik tanpa credential di URL. Respons hasil diperiksa ukuran dan jenisnya. Transport native membatasi stream dan melarang redirect. Jalur CORS berbantuan SDK tetap tunduk pada kebijakan Puter. Error UI memakai pesan tetap dan tidak memuat payload mentah. CSP, COOP dan CORS global Lunar tidak diubah. Pop-up Puter dan pengiriman lintas origin perlu diperiksa pada deployment nyata dengan akun resmi.
