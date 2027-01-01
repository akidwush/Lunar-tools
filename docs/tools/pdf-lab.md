# PDF Lab

`pdf-lab` · tools · offline · kontrak v1

pdf-lib 1.17.1 memproses maksimum 250 MiB per batch. Default gabung. Pisahkan dengan titik koma antarbagian dan koma antarhalaman. Susun ulang dengan daftar halaman dan rotasi global atau per halaman. Mendukung gambar hingga 32 MP, teks, tanda air, metadata dan formulir. Worker mengembalikan satu atau beberapa PDF. PDF terenkripsi atau rentang kosong gagal.

Halaman React di `src/tools/pdf-lab/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/pdf-lab/src/worker.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.

## Atur halaman

Pilih nomor halaman asli untuk memindahkannya di susunan aktif, menambah rotasi 90°, mengeluarkan, atau memulihkan halaman ke akhir susunan. Kolom urutan manual dan rotasi semua tetap ada. Perubahan susunan mengosongkan hasil unduhan sebelumnya. Worker menerapkan urutan dan rotasi pada PDF baru. [Organizer Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/pdf-lab/src/workspace.js)

Chromium menjalankan buka dari katalog, pilih file, ubah urutan dan rotasi, keluarkan serta pulihkan halaman, lalu unduh pada 360, 390, 412 dan 1440 px. Tes membuka kembali PDF yang terunduh untuk memeriksa urutan dan sudut aktual. Daftar halaman memakai nomor dan status rotasi.

## Pratinjau halaman

Pilih nomor halaman lalu buka **Lihat pratinjau**. Lunar merender satu halaman terpilih, termasuk orientasi dari dokumen dan rotasi tambahan. Asu memakai grid thumbnail dan PDF.js 6.3.289. Lunar memakai versi yang sama dengan satu canvas aktif agar kebutuhan memori terbatas. [Implementasi Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/pdf-lab/src/workspace.js)

PDF.js dimuat hanya ketika pratinjau dibuka. Modul dan worker dilayani dari origin Lunar. File hingga 20 MiB dibaca ke worker lokal, sisi canvas maksimal 320 piksel, dan gambar tertanam di atas 4 MP dilewati. Pembukaan dan render masing-masing punya batas 12 detik. Menutup pratinjau melepas worker. Formulir XFA, anotasi dan WASM dinonaktifkan. Font atau format gambar yang memerlukan aset tambahan mungkin tidak tampil. Ekspor tetap memakai PDF-lib dan batas 250 MiB. [PDF.js Apache-2.0](../../public/licenses/pdfjs/LICENSE.txt)

TypeScript ketat, 15 uji engine, 9 uji PDF Chromium di Vite dev dan 2 uji PDF Chromium dari build produksi lulus. Uji dev memeriksa lebar 360, 390, 412 dan 1440 px. Audit advisory npm untuk PDF.js beserta dependency opsional menemukan 0 entri saat diperiksa. Simulasi pemblokiran worker pertama sempat memutus route karena impor URL statis. Setelah modul dan URL worker dimuat dari panel pratinjau, ekspor tetap lulus saat worker diblokir.

Build Vite lokal menghasilkan modul PDF.js 483,14 kB sebelum gzip dan worker 1.265,41 kB sebelum kompresi. Pengujian Chromium memeriksa piksel fixture merah/biru, ukuran canvas sesudah putar, PDF unduhan, permintaan jaringan lintas origin, dan ekspor saat renderer gagal dimuat. Screenshot aktual berada di artifact browser sebagai `local/pdf-page-preview-{390,1440}.png`. Android fisik dan dokumen berfont/langka belum diuji.

Branch `feat/pdf-lab-local-page-preview` bergantung pada organizer PR #60. Berkas implementasi adalah `src/tools/pdf-lab/PageThumbnail.tsx`, `PageOrganizer.tsx`, `ToolPage.tsx`, versi PDF.js di `package.json`, lisensi di folder publik dan cakupan di `tests/local-browser.spec.ts`. Registry, akses, database dan engine ekspor tidak diubah.
