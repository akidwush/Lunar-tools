# OCR Intel

`ocr-intel` · Tools · offline · kontrak v1. Baseline Lunar `cf6edcc91adb2924f7d9363051a970b983fc223e`. Branch `feat/local-ocr-intel`.

## Cakupan port

OCR Intelligence Asu membaca gambar atau dokumen melalui OCR.Space, menggunakan `OCR_SPACE_API_KEY`, menerima PDF dan dapat mengembalikan tautan searchable PDF. Lunar menyediakan pemrosesan lokal untuk ekstraksi teks JPG, PNG, dan WebP. Pilih bahasa Indonesia, Inggris, atau keduanya. Hasil teks bisa dikoreksi, disalin, dan diunduh sebagai TXT UTF-8. Input PDF, searchable PDF, dan pilihan mesin OCR.Space berada di luar port ini. [Backend Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/lib/ocr-intelligence.js) · [UI Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/assets/js/features/ocr-intelligence.js)

## Proses dan batas

Satu file per operasi, maksimal 10 MiB, 6 MP, dan 4096 piksel per sisi. Header gambar divalidasi sebelum decode. Browser mempertahankan resolusi, mengikuti orientasi gambar saat decode dan menggabungkan transparansi dengan latar putih sebelum mengirim buffer PNG ke worker. Tesseract LSTM menjalankan pengenalan di CPU. Setiap operasi memuat model yang dipilih saja, memiliki batas 60 detik, dan melepas worker ketika selesai, dibatalkan, atau halaman ditutup. Setelah aset tersedia dari origin Lunar, pengolahan gambar berjalan lokal. Tidak ada POST gambar atau teks, CDN model, panggilan OCR.Space, API eksekusi, atau kredensial provider.

Model bahasa, skrip worker, dan loader hanya diminta saat OCR dijalankan. Cache HTTP biasa dapat menyimpan aset statis. File pengguna dan hasil teks tinggal dalam sesi halaman sampai pengguna menyalin atau mengunduhnya. Teks kosong menghasilkan pesan perbaikan input. Data pengenalan dirender sebagai nilai textarea, dan nama unduhan mengikuti nama file. Kesalahan penyalinan tetap ditangani oleh komponen clipboard Lunar.

## Sumber dan lisensi

- Tesseract.js `7.0.0` dan Tesseract.js-core `7.0.0`, dipin dengan versi tepat. Adapter memakai pesan worker versi tersebut untuk bisa menghentikan worker sejak inisialisasi. Tes browser memeriksa fungsi terhadap worker asli. [Tesseract.js](https://github.com/naptha/tesseract.js/tree/v7.0.0) · [Tesseract.js-core](https://github.com/naptha/tesseract.js-core)
- Model LSTM Indonesia dan Inggris adalah `tessdata_fast` 4.1.0 pada commit `65727574dfcd264acbb0c3e07860e4e9e9b22185`. Byte sumber cocok dengan objek Git `3013f50c` dan `bbef4675`. Lunar mengompres dengan `gzip -n -9`. SHA-256 dan ketiga lisensi Apache 2.0 disertakan. [Model dan lisensi upstream](https://github.com/tesseract-ocr/tessdata_fast/tree/65727574dfcd264acbb0c3e07860e4e9e9b22185) · [Atribusi Lunar](../../public/licenses/ocr-intel/NOTICE.txt)
- Audit advisory npm atas dependency OCR melaporkan 0 advisory saat diperiksa. Angka itu mengikuti basis data npm dan tanggal pemeriksaan.

## Integrasi dan berkas

| Area | Perubahan |
| --- | --- |
| Engine | `src/tools/ocr-intel/input.ts` memeriksa berkas dan batas. `recognize.ts` membungkus worker Tesseract dan menyiapkan gambar. Model resmi dikompres di `models/`. |
| UI | `ToolPage.tsx` dan `styles.css` memakai Studio, file picker, clipboard dan unduhan bersama. `ToolGlyph.tsx` menambahkan ikon OCR. |
| Katalog | Manifest dan registry frontend menambah satu ID menjadi 31. Sinkronisasi owner memakai kategori Tools dengan default Member nonaktif. Kartu aktif tetap terlihat lintas membership. |
| Validasi | `input.test.ts`, fixture registrasi di `server/index.integration.test.ts`, dan `tests/ocr-intel-browser.spec.ts` dijalankan melalui workflow Core dan Browser. |

Tidak ada SQL, migrasi, backend OCR, perubahan entitlement, atau konfigurasi Vercel produksi. Tidak ada berkas aplikasi lama yang dihapus. Trimpath ditinjau terpisah. Sumbernya menempatkan glyph, mask, dan efek XML bergaya khusus. Lunar belum mempunyai jalur Drawing Progress yang dapat diuji di importer Alight Motion. Mengekspor outline OFL sebagai SVG tidak memverifikasi kontrak tersebut. [Engine Trimpath Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/assets/vendor/nexora/trimpath-engine.js#L744)

## Bukti

Chromium memeriksa katalog, penolakan akses, model yang baru dimuat ketika dipakai, ekstraksi WebP Indonesia, PNG Inggris, dan JPEG campuran, pembatalan yang menutup worker, koreksi, clipboard, serta isi TXT hasil unduhan. Fixture tidak mengirim trafik lintas origin atau POST. Pemeriksaan kontrol dan overflow pada 360, 390, 412, dan 1440 px. Screenshot yang diunggah CI ada di `local/ocr-intel-390.png` dan `local/ocr-intel-1440.png`.

Waktu dev pada fixture 1080 × 340 di Linux Chromium headless sekitar 1391 ms untuk WebP Indonesia dan 1405 ms untuk PNG Inggris, diukur dari tindakan sampai teks muncul. Satu percobaan awal terhenti pada label kartu tamu dan hitungan Vite yang memasukkan modul URL model bahasa sebagai unduhan bobot. Fixture memeriksa label tamu yang sebenarnya serta membedakan modul URL dari bobot. Aset bahasa kini dimuat terpisah.

Performa Android fisik, tulisan tangan, dokumen berotasi ekstrem, dan kualitas relatif terhadap OCR.Space belum diuji. Hasil fixture tidak mengukur akurasi dokumen nyata. SHA commit, CI, dan status Preview tercatat pada draft PR.

TypeScript frontend dan server, build Vite, pengecekan artefak keamanan, validasi Docker Compose, 3 uji input dan 17 integrasi server lulus lokal. Empat uji shell katalog produksi sebelumnya memverifikasi semua 31 route pada 360 dan 1440 px. Run produksi final lulus keempat skenario OCR, termasuk gambar kosong, unduhan aktual, pembatalan, dan tenggat virtual 60 detik. Pengujian awal produksi menemukan fetch yang ditahan dapat menunda blok cleanup. Listener abort sekarang menghentikan worker langsung. Tes final memastikan worker tertutup sebelum fixture melepas respons.

Pada run produksi final Linux Chromium headless, fixture 1080 × 340 membutuhkan 1433 ms untuk WebP Indonesia dan 857 ms untuk PNG Inggris. Ukuran keluaran build sebelum kompresi HTTP mencakup sekitar 3,90 MB loader scalar LSTM, 111 kB skrip worker, 610 kB model Indonesia, dan 1,98 MB model Inggris. Hanya model bahasa yang dipilih diminta. Memori puncak belum diukur.
