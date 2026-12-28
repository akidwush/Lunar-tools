# Dasbor platform Lunar

## Admin

Lunar Control menampilkan Ringkasan, Pengaturan Website, Pengumuman, Log Audit, dan Laporan Pengguna. Modul ini memakai sesi yang ada dan memerlukan satu owner aktif. Ringkasan menghitung profil, masa berlaku VIP, penangguhan, tool, dan kategori langsung dari PostgreSQL. Status layanan menunjukkan hasil koneksi database dan mode maintenance website.

Pengaturan Website menyimpan nama, URL HTTPS untuk logo, favicon, banner dan video, About, Support, dan sampai delapan tautan resmi. Simpan tersedia setelah pratinjau. Favicon muncul di pratinjau dan menjadi ikon tab halaman publik. Kolom kosong mengembalikan ikon sebelumnya atau default browser jika belum ada deklarasi favicon. Payload pengaturan lama yang tidak membawa kolom favicon mempertahankan nilai yang sudah tersimpan. Versi baris menolak penyimpanan dari tab yang memakai data lama. Maintenance menampilkan pesan publik dan memblokir pembukaan serta permintaan baru ke engine tool. Engine offline yang sudah terbuka tetap berjalan di browser yang memuatnya.

Status pengumuman adalah draf, aktif, atau arsip. Mulai dan akhir dimasukkan dalam waktu lokal, disimpan sebagai UTC, dan dievaluasi server saat halaman publik membaca data. Pusat pengumuman menampilkan hingga 50 pengumuman aktif terbaru. Pusat dan menu yang sedang terlihat memeriksa jadwal ulang setiap 30 detik, sehingga pengumuman baru atau kedaluwarsa tercermin tanpa reload. Pengguna dapat menandai tiap pengumuman dibaca dan melihat jumlah yang belum dibaca di menu. Browser menyimpan ID dan versi saja untuk paling banyak 120 pengumuman yang terakhir ditandai. Mengedit pengumuman menaikkan versi dan membuat revisi tampil belum dibaca lagi. Log Audit hanya menampilkan metadata aktivitas dan menggunakan filter per jenis aktivitas serta 20 baris per halaman. Snapshot perubahan tidak dikirim ke browser.

Laporan publik menerima teks 10–2.000 karakter dan jenis masukan atau bug. PostgreSQL membatasi lima laporan dalam 10 menit per kunci pseudonim agar batas berlaku lintas replika. Kunci diturunkan dari alamat yang diterima server lewat kebijakan reverse proxy yang ada. Alamat mentah, email, dan lampiran tidak disimpan. Owner dapat menandai laporan baru, ditinjau, atau selesai.

## Publik

About dan Support memakai konten serta tautan yang diisi owner. Profil membaca email, membership, dan masa berlaku VIP dari sesi sendiri. Favorit, terakhir digunakan, dan metadata unduhan berada di penyimpanan lokal browser. Riwayat mencatat permintaan unduhan dari tool setelah file siap. Browser tidak memberi aplikasi konfirmasi bahwa file akhirnya tersimpan di disk. Riwayat menyimpan ID lokal, nama file, waktu, dan ID tool. Pengguna dapat menghapus satu entri atau membersihkan seluruh riwayat. Profil akun menampilkan keanggotaan dan email dari sesi. Autentikasi existing menyediakan login, daftar, refresh sesi, dan logout.

## Migrasi dan verifikasi

`database/004_platform.sql` menambah empat tabel, indeks, dan fungsi SQL invoker. RLS aktif serta akses Data API langsung untuk anon dan authenticated dicabut. Fungsi mutasi owner memeriksa actor di PostgreSQL dan mencatat metadata audit dalam transaksi yang sama. Jalankan migrasi di proyek yang sudah menerapkan 001–003 sebelum mengaktifkan modul admin pada deployment produksi yang disetujui. Katalog lama tetap dapat membuka tool jika Data API mengembalikan kode tabel belum tersedia.

Jalankan tes server dan `tests/platform-browser.spec.ts`. Chromium CI menggunakan fixture terkontrol. Untuk uji integrasi lokal, pasang 001–004 pada PostgreSQL terisolasi, gunakan Data API yang menerima kredensial fixture, lalu jalankan spec dengan `LUNAR_PLATFORM_TEST_DB=1` dan `LUNAR_PLATFORM_TEST_ORIGIN` menunjuk situs lokal. Variabel itu mematikan stubbing API browser dan mengandalkan dua sesi fixture `owner-fixture` dan `member-fixture`. Pemeriksaan preview CI hanya memastikan build Vercel dari commit PR. Tidak ada migrasi produksi dalam pengujian.
