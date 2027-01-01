# Anime Discover di Lunar Tools

ID `anime-discover` menggunakan kategori `tools` dan mode `browser-online`. Sinkronisasi owner mendaftarkan tool sebagai Member nonaktif. Tidak ada adapter inference, migrasi, atau penulisan database di PR ini.

## A. Lingkup dan sumber

Port dari Nexora Anime Discover di Asu commit `b4b14f40693d3d6e1a02d3061e033a40b8c98e2f`. `assets/js/anime-gallery.js` memuat kontrak pencarian Waifu.im, sedangkan `assets/js/anime-gallery-nekosbest.js` mendokumentasikan akses browser langsung ke API NEKOSBEST, termasuk metadata kategori, pencarian dan batch. `lib/anime-gallery.js` menjadi pembanding normalisasi. [Donor](https://github.com/akidwush/Asu-memek-work-bangsat/tree/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f)

Port mempertahankan dua provider, ilustrasi, kategori reaksi GIF, query judul/tag, sumber, simpan lokal, dan salin tautan. Filter Waifu.im mencakup tag dan orientasi. Filter kreator, sort manual, dan ukuran minimum dari donor tidak ikut pada putaran ini. Gambar dan atribusi tetap berasal dari provider. [Waifu.im](https://docs.waifu.im/) · [NEKOSBEST](https://docs.nekos.best/)

## B. Temuan dan perubahan

- Workspace lama donor menggunakan mosaik. Lunar memakai satu artikel per tinggi feed dengan CSS scroll snap vertikal. Potret dan lanskap memakai ukuran `contain`. GIF memakai elemen gambar dan dapat dijalankan secara eksplisit saat reduced motion aktif.
- Semua Tools memakai baris isi ikon dan nama, tinggi seragam per kategori, serta dua kolom pada ponsel dan tiga pada desktop. Home memakai grid yang sudah ada.
- Prompt AI Placeholder Studio membaca capability sebagai mati ketika flag belum ada. Kontrak gratis Placeholdr sudah pernah terlihat hidup dari runner sebelumnya. Ketersediaan menjadi default untuk Member jika flag tidak diatur. Owner tetap bisa menonaktifkan dengan `PLACEHOLDER_PROMPT_PROVIDER_AUTHORIZED=false`. Peringatan URL publik, cooldown dan mode Classic dipertahankan. [Placeholder Studio](placeholder-studio.md)

## C. Berkas dan arsitektur

`gallery.ts` menangani provider, validasi dan cooldown. `ToolPage.tsx` dan `styles.css` menangani portal feed. Manifest, registry dan ikon menghubungkan tool yang sama pada rute kanonis `/#/tools/anime-discover`. `launcher.css` hanya mengubah grid empat lama yang digunakan di Semua Tools. `server/handler.ts` mengubah default capability Placeholder. Tidak ada dependency baru.

## D. Data dan batas

Request browser ke provider per origin tetap, tanpa cookie Lunar. Query dibatasi 80 karakter, JSON 512 KiB, dan permintaan 12 detik. Status 429 meminta jeda berdasarkan header provider apabila tersedia. Respons Waifu.im harus berstatus SFW eksplisit dan media harus dari CDN yang didukung. Gambar NEKOSBEST hanya dari jalur API media yang dikenal. Metadata dan maksimal 40 gambar tersimpan sebagai referensi URL di browser, sesuai tindakan pengguna.

## E. Database

Tidak ada perubahan Supabase, SQL, role, migrasi, atau pengaturan provider yang sudah disimpan operator. Aktivasi kartu mengikuti alur katalog owner.

## F. Verifikasi

Core CI menjalankan tes konfigurasi HTTP, registry, build dan kontrak provider. Chromium menguji katalog, viewport, scroll, SFW, simpan ulang, GIF pada reduced motion, dan opt-out Placeholder dengan fixture. Endpoint produksi tidak dipanggil atau diuji memakai akun pengguna. Lihat hasil workflow di PR.

## G. Bukti visual

Workflow Chromium menyimpan feed dan Semua Tools pada 390 dan 1440 px. Raster uji lokal berisi warna sintetis. Hasil screenshot membuktikan layout aplikasi yang dirender dari fixture.

## H. Rilis

Basis `aa2804424194ec83595cf9cbf1c3f4b8c8cc0d77`. Status branch dan CI dicatat pada PR. Ketersediaan dan kuota provider live, perilaku perangkat fisik, serta override lingkungan produksi perlu diperiksa saat rollout owner.
