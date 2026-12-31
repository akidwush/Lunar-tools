# PDF Lab

`pdf-lab` · tools · offline · kontrak v1

pdf-lib 1.17.1 memproses maksimum 250 MiB per batch. Default gabung. Pisahkan dengan titik koma antarbagian dan koma antarhalaman. Susun ulang dengan daftar halaman dan rotasi global atau per halaman. Mendukung gambar hingga 32 MP, teks, tanda air, metadata dan formulir. Worker mengembalikan satu atau beberapa PDF. PDF terenkripsi atau rentang kosong gagal. Tidak ada pratinjau thumbnail halaman.

Halaman React di `src/tools/pdf-lab/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/pdf-lab/src/worker.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.

## Atur halaman

Pilih nomor halaman asli untuk memindahkannya di susunan aktif, menambah rotasi 90°, mengeluarkan, atau memulihkan halaman ke akhir susunan. Kolom urutan manual dan rotasi semua tetap ada. Perubahan susunan mengosongkan hasil unduhan sebelumnya. Worker menerapkan urutan dan rotasi pada PDF baru. [Organizer Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/pdf-lab/src/workspace.js)

Chromium menjalankan buka dari katalog, pilih file, ubah urutan dan rotasi, keluarkan serta pulihkan halaman, lalu unduh pada 360, 390, 412 dan 1440 px. Tes membuka kembali PDF yang terunduh untuk memeriksa urutan dan sudut aktual. Daftar halaman memakai nomor dan status rotasi. Thumbnail PDF.js donor belum dipindahkan.
