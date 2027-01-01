# Lunar AI Video

`ai-video` · Tools · browser-online · kontrak v1. Branch `feat/puter-ai-video` berbasis Lunar `cf6edcc91adb2924f7d9363051a970b983fc223e`.

## Cakupan port

Asu memakai Puter.js `ai.txt2vid()` untuk Wan 2.7 T2V/I2V dan Together Veo 3.1/Lite. Lunar mengikuti kontrak resmi terkini dengan workspace yang mengutamakan video vertikal. Integrasi memakai SDK yang sudah digunakan AI Image, aset contoh yang dibuat khusus untuk pengujian, dan kode TypeScript Lunar. [Donor Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/assets/js/features/puter-video.js) · [Kontrak Puter txt2vid](https://docs.puter.com/AI/txt2vid/)

| Pilihan Lunar | Mode | Durasi | Resolusi dan rasio |
| --- | --- | --- | --- |
| Wan 2.7 | Teks dan frame pertama. Model T2V dan I2V terpisah. | 2–15 detik bulat, default 5 | 720p dan 1080p. Vertikal 9:16 sebagai default, horizontal 16:9 sebagai opsi. |
| Veo 3.1 Lite dan Veo 3.1 melalui Together | Teks atau frame pertama. Model sama untuk kedua mode. | 4, 6 atau 8 detik | Default provider. SDK tidak menerima ukuran dari form Lunar. Veo menghasilkan audio. |

Prompt maksimal 1800 karakter. Frame pertama menerima JPG, PNG, dan WebP hingga 5 MiB, 8 MP, 4096 piksel per sisi. Header diperiksa sebelum decode dan browser memeriksa image bitmap. Berkas asli dikirim ke Puter sebagai File saat pengguna menyetujui generasi. SDK dapat menaruh file sementara untuk gambar besar sesuai kebijakan Puter. Lunar tidak mengirim gambar ke backend sendiri. [Kontrak gambar Puter](https://docs.puter.com/AI/txt2vid/#image-inputs)

## Akses, saldo, dan permintaan

Lunar mengecek izin lewat route detail ketika halaman dibuka dan sekali lagi sebelum mengirim generasi. SDK meminta login eksplisit ke akun Puter pengguna. Lunar memeriksa identitas akun itu sebelum mengirim, membaca atau menghapus hasil. Kuota bulanan tampil ketika field resmi tersedia. Biaya akhir mengikuti tier, model dan durasi Puter, termasuk kemungkinan clip dipersingkat karena saldo. Setiap kiriman memerlukan persetujuan penggunaan allowance atau kredit, dan perubahan input menghapus persetujuan lama. [Puter Rate Limits and Quotas](https://docs.puter.com/rate-limits-and-quotas/)

Persiapan dapat dibatalkan. Setelah dikirim, UI menunggu promise provider dan menampilkan status tanpa persentase perkiraan. Setelah 120 detik UI memberi tahu bahwa job masih berjalan. Penguncian tetap aktif dalam dokumen/tab yang sama, termasuk ketika pengguna pindah route dan membukanya lagi. Penguncian berakhir setelah promise provider settle dan langkah pengambilan/pembersihan selesai. Lunar tidak mengulang request berbayar. Reload penuh atau penutupan tab bisa menghentikan proses frontend sementara job provider masih berjalan. Puter menetapkan batas job dan konkurensi pada akun.

## Hasil dan pembersihan

Satu pemanggilan `ai.txt2vid(prompt, options)` memakai `puter_output_path` temp milik akun, dengan nama acak yang dibuat Lunar. Hasil dibaca melalui `fs.stat(path, { returnSize: true })` dan `fs.read(path, { offset: 0, byte_count: size })` hingga 64 MiB. Bytes aktual dan signature MP4/WebM diperiksa. Video lokal menggunakan URL blob untuk pratinjau, metadata durasi/dimensi aktual dan unduhan asli. Pratinjau menerima hingga 4096 piksel per sisi dan 8,5 MP. UI melaporkan klip yang lebih pendek dari pilihan. File asli tetap dapat diunduh bila codec tidak diputar oleh browser. [Puter fs.stat](https://docs.puter.com/FS/stat/) · [Puter fs.read](https://docs.puter.com/FS/read/)

Setelah pembacaan atau kegagalan, Lunar menghapus file sementara dengan `recursive: false` hanya bila akun masih cocok. UI melaporkan cleanup yang belum terkonfirmasi. Pergantian akun atau penutupan seluruh halaman bisa menyisakan file temp di akun sebelumnya. Tidak ada proxy video, URL provider arbitrer, retry generasi, atau credential Lunar di SDK. [Puter fs.delete](https://docs.puter.com/FS/delete/)

## Berkas dan integrasi

- `src/tools/ai-video/options.ts` menetapkan model, opsi, dan validasi referensi. `engine.ts` menangani akses ulang, job tunggal, metadata file, pembacaan batas dan cleanup.
- `ToolPage.tsx`, `VideoResult.tsx`, dan `styles.css` menangani form, persetujuan, kontrol playback, hasil dan download. Token dan kontrol Lunar tetap menjadi dasar tema.
- Tipe SDK dan helper temp-file AI Image diperluas agar bisa dipakai video. Jalur pemrosesan gambar, format PNG dan default AI Image tetap berlaku. Tidak ada dependency npm baru.
- Manifest, registry frontend, ikon, serta fixture HTTP menambahkan satu ID. Sinkronisasi owner mendaftarkannya sebagai Member nonaktif di kategori Tools. Tidak ada SQL, backend generasi atau konfigurasi produksi baru.
- Tes engine berada di `src/tools/ai-video/contracts.test.ts`. Browser memakai `tests/ai-video-browser.spec.ts` dan satu MP4 sintetis tanpa trek audio. Aset contoh dibuat dengan FFmpeg dari latar solid dan kotak berwarna. Kedua workflow CI menjalankan tes baru.

## Validasi dan batas

Build lokal mempertahankan byte MP4 180 × 320 berdurasi 1,5 detik dari fixture hingga berkas unduhan. Uji memeriksa izin, panggilan SDK tunggal, model & frame pertama, metadata nyata, hasil lebih pendek, pemisahan akun, batas file, penolakan saldo, serta lock selama perpindahan route. Screenshot layar 390 dan 1440 px tersimpan sebagai `local/ai-video-390.png` dan `local/ai-video-1440.png` pada artifact CI. Verifikasi overflow dan kontrol juga memakai 360 dan 412 px. Suite integrasi HTTP menggunakan database fixture dan memperoleh default Member nonaktif.

Pengujian browser memakai SDK fixture pada domain SDK resmi yang diintersep dan video sintetis. Belum ada verifikasi sesi Puter live, generasi test mode live, generasi berbayar, atau pengukuran latensi provider. Pengujian HP fisik belum dilakukan. Harga nominal, ketersediaan model per akun, dan ukuran default Veo ditentukan provider. SHA commit, hasil CI dan Preview dilacak di PR.

TypeScript frontend dan server, build Vite, verifikasi artefak, Docker Compose config, 17 uji kontrak AI Image/Video, 17 uji integrasi HTTP, dan 9 uji Chromium dari build produksi lulus lokal. Dua assertion awal browser memakai jumlah cek akses tetap dan pencarian label select yang tidak sesuai perilaku Playwright. Fixture akhir memverifikasi kenaikan cek akses menjelang kiriman dan memakai role combobox. Pengujian integrasi awal tertahan karena disk sementara penuh. Menjalankan fixture TLS dari RAM menyelesaikan hambatan tanpa mengubah tes.
