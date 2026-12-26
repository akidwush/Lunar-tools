# Motion Control

ID `motion-control`. Kategori katalog Eksternal, akses awal Member, nonaktif. Kontrak v1. Direktori merender dan memfilter daftar lokal. Pemrosesan animasi berlangsung di situs yang dipilih pengguna.

Sumber perilaku: `motioncontrol` di Asu-memek-work-bangsat `d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f`, modul `assets/js/features/motion-control-directory.js` dan referensi URL di `database/migrations/051_motion_control_directory.sql`. Implementasi Lunar menggunakan React dan TypeScript dengan nama serta tautan publik. Daftar lokal menghindari kebutuhan database pengaturan kedua.

- Filter: semua layanan, transfer gerakan, animasi karakter, atau ganti karakter. Output berupa daftar hasil dan tautan HTTPS yang terbuka di tab baru.
- Data pengguna: direktori tidak meminta unggahan, akun provider, atau kunci tambahan. Pemilihan filter tidak menghubungi provider.
- Validasi: enam tautan publik memberi HTTP 200 saat diperiksa. Wan Animate 2 14B memberi HTTP 401 dan dikeluarkan. HTTP 200 hanya memverifikasi halaman bisa dibuka. Harga, status antrean, dan hasil animasi ditentukan di situs tujuan.
- Chromium memeriksa katalog → direktori → filter → tautan keluar dengan fixture. Pendaftaran dan aktivasi kartu mengikuti proses katalog Lunar yang berlaku.
