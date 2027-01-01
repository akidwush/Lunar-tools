# OCR Intel

`ocr-intel` · Tools · offline · kontrak v1. Baseline Lunar `cf6edcc91adb2924f7d9363051a970b983fc223e`. Branch `feat/local-ocr-intel`.

## Cakupan port

OCR Intelligence Asu membaca gambar atau dokumen melalui OCR.Space, menggunakan `OCR_SPACE_API_KEY`, menerima PDF dan dapat mengembalikan tautan searchable PDF. Lunar menyediakan pemrosesan lokal untuk ekstraksi teks JPG, PNG, dan WebP. Pilih bahasa Indonesia, Inggris, atau keduanya. Hasil teks bisa dikoreksi, disalin, dan diunduh sebagai TXT UTF-8. Pengembangan pada branch `feat/ocr-intel-pdf` menambah input PDF, pratinjau per halaman, dan ekspor searchable PDF yang diproses lokal. Pilihan mesin OCR.Space tetap di luar cakupan. [Backend Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/lib/ocr-intelligence.js) · [UI Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/assets/js/features/ocr-intelligence.js)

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

## PDF scan lokal dan lapisan pencarian

Branch `feat/ocr-intel-pdf` bertumpu pada PR #63 (`445c90ad6981ef96cd59af73f0c3480bd80dca86`). PDF.js `6.3.289` memakai versi dan salinan lisensi yang sama dengan PR #61 dan #65. Dependensi tunggal dipakai bersama saat branch tersebut digabung. Worker, parser, model, dan font dimuat dari origin Lunar ketika dibutuhkan. File dan teks hasil OCR tetap di browser.

- Maksimal 12 MiB, 12 halaman, dan 200.000 karakter hasil. PDF rusak ditolak. PDF dengan kata sandi dan PDF yang tetap terenkripsi meski bisa dibuka tanpa kata sandi juga ditolak.
- Satu halaman dirender pada satu waktu. Skala OCR menargetkan 200 DPI dengan batas 4 MP dan 4096 piksel per sisi. PDF.js menolak gambar tertanam di atas 16 MP. Kanvas RGBA 4 MP memerlukan ruang hingga sekitar 16 MB untuk pikselnya sendiri, di luar parser, buffer PNG, dokumen, dan Tesseract. Pemrosesan memiliki tenggat 180 detik. Pembatalan menutup kedua worker. Setelah satu halaman diproses, kanvas dilepas dan hanya thumbnail maksimal 320 px, teks, serta geometri kata disimpan.
- Halaman dengan teks asli yang terbaca menggunakan teks PDF tersebut. OCR tidak menebak posisi atau menimpa teks yang ada. Jika satu halaman memiliki gambar scan dan hanya sebagian teks native, bagian gambar pada halaman itu tidak dikenali. Hasil TXT menyertakan bagian bernomor per halaman. Pilihan halaman menampilkan thumbnail serta teks yang dapat disalin.
- Ekspor menambahkan operator PDF dengan mode render teks 3 (tidak terlihat) ke halaman scan. Posisi kata dipetakan balik lewat invers transformasi viewport PDF.js sehingga mempertimbangkan CropBox, rotasi, dan skala unit. Noto Sans OFL disubset dan dipakai untuk menghindari penggantian karakter tanpa pemberitahuan. Font ini sudah digunakan Text to Vector.
- Jika geometri tidak cukup, karakter tidak tersedia pada font, PDF ditandatangani, atau pembuat PDF gagal memuat dokumen, gunakan TXT. Ekspor PDF tidak meraster ulang halaman atau menambahkan layer ke halaman dengan teks native. Isinya tetap membawa konten dokumen sumber. Alat ini bukan sanitizer PDF atau pemeriksa tanda tangan. Tulisan tangan, halaman campuran, font kompleks dan hasil OCR dari dokumen nyata belum dievaluasi.
- PDF.js memakai Apache 2.0 dengan [lisensi distribusi](../../public/licenses/pdfjs/LICENSE.txt). Pembuatan PDF menggunakan PDF-Lib existing dan `@pdf-lib/fontkit@1.1.1`, fork yang mendeklarasikan MIT. Lisensi [Fontkit upstream](../../public/licenses/ocr-intel/fontkit-MIT.txt) dan [OFL Noto](../../public/licenses/text-to-vector/Noto-OFL.txt) disertakan. Tidak ada font ganda, provider OCR, atau perubahan akses/registrasi.

### Uji PDF

Fixture berisi dua scan sintetis dan satu halaman dengan teks asli. Salah satu scan memiliki CropBox ber-offset dan rotasi metadata 90°. Chromium membuka tool lewat katalog Member, menjalankan PDF.js dan Tesseract asli, memilih hasil per halaman, mengunduh TXT, lalu membuka ulang PDF terunduh lewat PDF.js. Uji parser memeriksa teks dan posisi awal kata, jumlah halaman, CropBox, rotasi, dan kesamaan piksel pada raster asli dan hasil. PDF unduhan diuji dengan parser terpisah di luar browser pada fixture yang sama.

Fixture terenkripsi dibuat dari halaman kosong milik pengujian. Keduanya memakai AES-128 via pypdf dengan kata sandi pemilik khusus fixture. `password.pdf` memakai kata sandi pembuka `fixture-only`. `encrypted.pdf` memakai kata sandi pembuka kosong. Aplikasi menolak keduanya tanpa mencoba kata sandi apa pun.

Browser juga memeriksa izin, header rusak, batas halaman, penutupan worker saat pembatalan, dan pemindaian ulang. Uji privasi tidak melihat POST atau trafik lintas origin. Layout diperiksa pada 360, 390, 412, dan 1440 px. Screenshot CI tersedia pada `local/ocr-intel-pdf-390.png` dan `local/ocr-intel-pdf-1440.png`. Performa dan penggunaan memori di HP fisik belum diukur.

Build produksi Chromium menyelesaikan fixture PDF dalam sekitar 1,37 detik dari tombol sampai teks tampil pada Linux headless. Empat regresi browser OCR gambar dan tiga skenario PDF lulus. PyMuPDF merender ulang sumber dan hasil pada 1,5×, mengekstrak teks yang diharapkan, dan menemukan 0 piksel berbeda pada ketiga halaman (864 × 324, 878 × 324, 864 × 324). Tujuh unit test OCR dan 17 integrasi server lulus. Audit npm atas dependency OCR/PDF yang dipin melaporkan 0 advisory saat diperiksa.
