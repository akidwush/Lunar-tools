# Deployment dan sinkronisasi

Vercel dan VPS menyajikan workspace dari Vite dan memakai server Lunar untuk katalog serta membership. Inferensi berjalan pada browser. Aplikasi Lunar tidak memerlukan API key Puter atau fungsi inference Vercel.

Setelah commit yang memuat `ai-image` dilayani oleh Production, masuk ke **Lunar Control → Management Tools → Sinkronkan Tool** sebagai owner. Untuk ID baru, dialog menampilkan Lunar AI Image di kategori `tools`. Sinkronisasi membuat baris sebagai Member dan nonaktif. Aktivasi dikelola pemilik setelah pemeriksaan akun Puter dan alur provider. Jika tool sudah terdaftar, gunakan editor kartu untuk memeriksa status dan kategori. [Alur katalog Lunar](../../CATALOG_RELEASE_MOBILE.md)

Jika nama belum muncul, pastikan deployment berasal dari commit yang memuat manifest ini dan kategori `tools` aktif. Vercel Preview memakai pembatasan dan sesi terpisah. Jika SDK gagal dimuat, cek koneksi dan kebijakan terhadap `js.puter.com`. Jika login diblokir, izinkan jendela Puter dari browser yang dipakai. Jika allowance tidak tampil, hubungkan kembali atau periksa laporan Puter. Baris katalog tidak dibuat oleh merge atau build.
