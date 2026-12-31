# Lunar AI Image

Tool `ai-image` ada di kategori `tools`. Rute kanonis `/#/tools/ai-image` mengikuti akses Member dan status aktif yang dikelola owner. Mode eksekusi `browser-online` mengirim permintaan gambar dari browser ke Puter dengan akun dan allowance pengguna.

- **Buat** memakai prompt. **Edit** memakai satu sumber. **Referensi** memakai satu gambar sebagai acuan. **Multi-referensi** memakai dua hingga empat gambar dalam urutan unggah.
- Pilih model yang kompatibel, rasio, kualitas dan gaya. Masing-masing opsi memengaruhi permintaan. Batas prompt final, termasuk gaya, adalah 2.000 karakter.
- Hubungkan Puter lewat tombol akun. Tool menampilkan allowance yang dikembalikan SDK. Puter dapat menolak model atau permintaan sesuai akun, kuota, atau kebijakan.
- Hasil memuat ukuran piksel aktual. Buka pratinjau penuh, unduh, salin prompt, buat ulang, atau masukkan hasil kembali sebagai sumber edit, variasi, atau referensi.
- Lunar menyimpan gambar dan prompt di memori selama halaman terbuka. Puter menerima prompt dan gambar yang diperlukan serta dapat menyimpan file sementara. Lihat [privasi](ai-image/SECURITY_PRIVACY.md).

Katalog berisi sepuluh ID kurasi Nexora. Saat discovery berhasil, tersedia irisan dengan model yang dilaporkan Puter. Katalog cadangan diberi label ketika discovery gagal. Model cadangan dan opsi per model berasal dari kode sumber dan perlu verifikasi live untuk akun yang digunakan. [Kontrak runtime](ai-image/PUTER_RUNTIME.md) · [Rilis dan sinkronisasi](ai-image/DEPLOYMENT.md)
