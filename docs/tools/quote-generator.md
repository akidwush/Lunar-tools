# Quote Generator

`quote-generator` · tools · offline · kontrak v1

Kanvas lokal merender kutipan monokrom dan atribusi menjadi JPG 1080 ×
1350. Maksimal 700 karakter kutipan dan 100 karakter atribusi. Gunakan
**Sorot pilihan** untuk menandai teks terpilih atau ketik `[teks]`.
Wrap mempertahankan baris kosong yang eksplisit dan memecah kata panjang
pada batas grafem. Pratinjau memakai kanvas yang sama dengan unduhan.
Jika teks tidak muat pada ukuran terkecil, pendekkan teks atau kurangi
baris kosong.

`src/tools/quote-generator/` menggunakan Canvas 2D serta font Georgia
dari sistem pengguna. Tidak ada worker, upload, penyimpanan akun, atau
layanan eksternal. Akses mengikuti katalog Lunar.

[Quote Generator Nexora](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/apps/quote-generator/index.html)
menjadi referensi fitur kutipan, sorotan, atribusi dan format JPG.
Implementasi Lunar memakai komposisi grafis sendiri dan tidak menyertakan
kode, font web, ataupun gambar latar eksternal dari referensi.

Tes unit memeriksa markup sorotan, pemenggalan grafem, dan baris kosong.
Tes Chromium membuka tool, menyorot pilihan, memeriksa kanvas, dan membaca
ukuran JPG yang diunduh.
