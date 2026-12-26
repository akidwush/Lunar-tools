# PDF Lab

`pdf-lab` · tools · offline · kontrak v1

pdf-lib 1.17.1 memproses maksimum 250 MiB per batch. Default gabung. Pisahkan dengan titik koma antarbagian dan koma antarhalaman. Susun ulang dengan daftar halaman dan satu rotasi per ekspor. Mendukung gambar hingga 32 MP, teks, tanda air, metadata dan formulir. Worker mengembalikan satu atau beberapa PDF. PDF terenkripsi atau rentang kosong gagal. Tidak ada pratinjau thumbnail halaman.

Halaman React di `src/tools/pdf-lab/`. Katalog memeriksa akses sebelum membuka halaman. Registrasi awal nonaktif untuk Member. Pemrosesan lokal tanpa upload. Menutup halaman menghentikan worker jika digunakan.

[Sumber dika-nexora-ganteng](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/pdf-lab/src/worker.js). Izin redistribusi publik belum diverifikasi. Pengujian di `src/tools/local-engines.test.ts` dan `tests/local-browser.spec.ts`. Belum ada benchmark lintas perangkat.
