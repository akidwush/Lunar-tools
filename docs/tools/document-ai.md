# Document AI

`document-ai` · Tools · browser-online · kontrak v1. Branch `feat/local-document-ai` berbasis Lunar `cf6edcc91adb2924f7d9363051a970b983fc223e`.

## Cakupan port

Asu memakai server Gemini dan kuota analisis/Q&A per pengguna. Server donor menerima PDF, gambar, TXT, Markdown, atau CSV. Fitur donor mencakup ringkasan, catatan, tabel, ekstraksi dan pertanyaan. Lunar menyediakan ekstraksi PDF berlapis teks dan TXT UTF-8 di perangkat, pratinjau dan ekspor teks lokal, serta ringkasan dan tanya jawab opsional melalui akun Puter pengguna. OCR, gambar dan parser Markdown/CSV, tabel terstruktur, mode belajar, dan riwayat percakapan belum tercakup. [Backend Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/lib/document-ai.js) · [UI Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/assets/js/features/document-ai.js)

## Ekstraksi lokal

PDF.js `6.3.289` mengambil teks melalui worker yang dilayani origin Lunar. File sumber bukan URL. Worker dibuka hanya untuk PDF, merilis halaman setelah pembacaan, dan ditutup setelah selesai, dibatalkan, atau mencapai tenggat. Ekstraksi tidak merender anotasi, menjalankan JavaScript PDF, membuka tautan, atau mengirim dokumen ke server. XFA dan WASM dinonaktifkan. Versi dan lisensinya sama dengan yang dipakai pada PR #61. Document AI dapat direview langsung terhadap `main` karena menambahkan pin dan lisensinya sendiri. [PDF.js](https://github.com/mozilla/pdf.js) · [Lisensi Apache 2.0](../../public/licenses/pdfjs/LICENSE.txt) · [PR #61](https://github.com/akidwush/Lunar-tools/pull/61)

Batas PDF 12 MiB dan 40 halaman. Batas TXT 192 KiB. Ekstraksi berhenti pada 120.000 karakter atau tenggat 30 detik. PDF menyimpan nomor halaman asli, termasuk halaman kosong. TXT dibagi menjadi bagian hingga 6.000 karakter. Citra scan tanpa lapisan teks mendapat pesan yang menjelaskan batas tersebut. Pengguna dapat mengganti halaman pratinjau, menyalin teks yang tampil, atau mengunduh seluruh teks sebagai TXT.

## Analisis pilihan melalui Puter

SDK Puter baru dimuat ketika pengguna membuka panel AI. Lunar memakai akun pengguna sendiri, memeriksa izin tool dan identitas sebelum mengirim, serta meminta persetujuan baru setelah pengaturan berubah atau permintaan selesai. Form memperlihatkan jumlah karakter dan menyediakan tinjauan teks yang akan dibagikan. Hanya bagian terpilih, pertanyaan jika ada, dan instruksi analisis yang dikirim. File asli, nama file, halaman lain dan riwayat percakapan tinggal di perangkat.

Analisis memakai kontrak `puter.ai.chat(messages, options)`, model resmi `gemini-3.1-flash-lite`, non-streaming, normalisasi respons, maksimal 1.200 token keluaran, dan `fallback: false`. Satu permintaan memuat maksimal 24.000 karakter teks terpilih dan 500 karakter pertanyaan. `AbortSignal` melepas penantian ketika pengguna membatalkan atau saat melewati tenggat 75 detik. UI menjelaskan bahwa permintaan yang telah dikirim masih dapat memakai allowance/kredit. Tidak ada retry otomatis, backend analisis, key Gemini Lunar, atau setting provider baru. [Puter Chat](https://docs.puter.com/AI/chat/) · [Kuota dan kredit](https://docs.puter.com/rate-limits-and-quotas/)

Teks dokumen selalu ditempatkan sebagai data dalam pesan pengguna yang terstruktur, terpisah dari peran sistem. Aplikasi tidak memberikan fungsi, browser automation, atau alat eksternal kepada model. Jawaban JSON divalidasi dan dirender sebagai teks polos. Kutipan ditampilkan hanya jika nomor bagian benar-benar dikirim dan isi kutipan terdapat di sana setelah normalisasi spasi. Cek ini membuktikan kecocokan kutipan dengan sumber, bukan inferensi model. Ringkasan dan jawaban dapat disalin atau diunduh bersama kutipan yang cocok.

## Berkas dan integrasi

- `src/tools/document-ai/document.ts` mengatur batas, TXT, dan pemilihan bagian. `pdf-text.ts` mengisolasi pembaca PDF.js. `analysis.ts` menyusun request, memeriksa akun dan menguji kutipan.
- `ToolPage.tsx`, `AnalysisPanel.tsx`, dan `styles.css` memakai Studio, kontrol file, clipboard, unduhan dan tema Lunar. Alur auth Puter menggunakan hook yang sudah dipakai AI Image.
- Manifest, registry, ikon, dan tes integrasi menambah satu ID. Sinkronisasi owner mendaftarkannya pada kategori Tools dengan default Member nonaktif. Tidak ada SQL, migrasi, atau perubahan hak akses. Tidak ada berkas aplikasi lama yang dihapus.
- Workflow Core dan Browser menjalankan `src/tools/document-ai/contracts.test.ts` dan `tests/document-ai-browser.spec.ts`. PDF fixture dibuat secara lokal dengan PDF-lib.

## Pengujian dan batas verifikasi

Tes browser mencakup katalog, akses tamu tanpa SDK, ekstraksi PDF/TXT, pemilihan halaman, clipboard, unduhan yang dibaca kembali, validasi kutipan, stimulus instruksi di dokumen, keluaran markup yang tetap teks, penolakan file rusak/kosong/lebih dari 40 halaman, saldo tidak cukup, dan pembatalan. Aset SDK diintersep dengan fixture dan tes mengamati request keluar. Screenshot aktual 390 dan 1440 px tersedia di artifact browser dengan nama `local/document-ai-390.png` dan `local/document-ai-1440.png`. Kontrol dan overflow juga diuji pada 360 dan 412 px.

Build Vite menghasilkan modul PDF lazy sekitar 483,50 kB sebelum gzip dan worker 1.265,41 kB sebelum kompresi HTTP. Parser lokal diuji di Chromium Linux. Sesi Puter live, generasi live, biaya aktual dan HP fisik belum diuji. Model fixture menguji kontrak, bukan akurasi ringkasan atau tanya jawab. Dokumen kompleks seperti PDF scan, tabel dengan urutan baca tidak lazim dan font khusus memerlukan validasi lanjutan. SHA, status CI dan Vercel Preview dicatat di PR.

Validasi lokal lulus untuk TypeScript frontend dan server, build Vite, Docker Compose config, pemeriksaan artefak, 16 uji kontrak Document AI/AI Image, 17 integrasi HTTP, dan 10 uji Chromium dari build produksi. Enam uji browser mencakup Document AI dan empat memeriksa regresi AI Image. Audit advisory npm terpisah untuk PDF.js dan dependensi transitifnya melaporkan 0 entri pada saat pemeriksaan.
