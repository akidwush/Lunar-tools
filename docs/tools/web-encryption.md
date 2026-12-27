# Web Enkripsi V2

ID `web-encryption`. Mode offline, kontrak versi 1. Kategori Tools, akses awal Member dan status awal nonaktif.

Port arsip data dari Asu `d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f`, berdasarkan `assets/js/features/web-encryption-engine.js` dan `assets/js/features/web-encryption.js`. Implementasi Lunar memakai Web Crypto dan format payload yang sama.

- Masukkan source UTF-8 hingga 5 MiB dan passphrase minimal 12 karakter. Enkripsi membuat arsip HTML dengan payload Nexora V2. Impor arsip HTML atau JSON V2 dan V1 hingga 8 MiB untuk dekripsi.
- Source dan passphrase diproses di worker lokal. Pembatalan menghentikan worker. Output dekripsi tampil sebagai teks dan dapat diunduh sebagai HTML.
- Arsip Lunar memuat data terenkripsi dalam penanda JSON Nexora. Untuk membukanya, impor kembali ke tool. Pembuka HTML mandiri yang menjalankan isi halaman tidak disertakan.
- Pengujian mencakup round-trip Unicode, fixture legacy, autentikasi ciphertext, salah passphrase, dan impor serta unduh Chromium.
