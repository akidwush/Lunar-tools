# Integrasi Lunar Tools #58–68

Baseline main cf6edcc91adb2924f7d9363051a970b983fc223e. Integrasi mempertahankan riwayat semua head #58–68, termasuk jalur #61 di atas #60 dan #66 di atas #63.

| PR | Head | Hasil yang dipertahankan |
| --- | --- | --- |
| #58 | 960d030 | Prompt AI Placeholder dan penanganan kuota Placeholdr. Mode AI mengikuti flag izin existing dari PR. |
| #59 | 0c04a4c | Dukungan hasil raster AI Image valid hingga 32 MiB dengan batas dimensi existing. |
| #60 | c0f13ed | Pemulihan sumber PSD pada browser, pengorganisasian halaman PDF offline. |
| #61 | cd35928 | Thumbnail halaman PDF Lab lokal. |
| #62 | 859b7ee | Pinch zoom dan pan Smart Cutout. |
| #63 | 445c90a | OCR Intel lokal untuk gambar Indonesia/Inggris. |
| #64 | 8646832 | AI Video melalui SDK Puter. |
| #65 | c93e178 | Document AI dengan ekstraksi teks lokal dan analisis Puter opsional. |
| #66 | e960dad | PDF scan lokal, TXT per halaman dan searchable PDF pada OCR Intel. |
| #67 | 1d8840e | IP & ASN Intelligence melalui RIPEstat untuk data routing publik. |
| #68 | 2c1d352 | Bantuan blueprint Puter pada Prompt Studio dengan compiler lokal. |

## Konflik dan validasi

Resolusi mempertahankan suite Placeholder, PSD dan PDF Lab pada file tes bersama. Registry, glyph, fixture katalog dan workflow menampung semua penambahan setelah penggabungan. PDF.js 6.3.289 dan lisensinya dipakai bersama tiga fitur PDF. Pola test OCR mencakup input dan PDF tanpa menjalankan input test dua kali. Repo memakai package.json dengan pin dan tidak mempunyai lockfile npm yang dilacak.

Manifest hasil gabungan memiliki 34 ID unik. Empat ID baru adalah OCR Intel, AI Video, Document AI dan IP & ASN Intelligence. Mereka memakai kategori Tools, Member, dan status awal nonaktif. Perubahan pada tool existing mempertahankan entri katalog yang sudah ada. Tes server terisolasi memverifikasi sync dua kali, otorisasi owner, sinkronisasi serentak, konfigurasi existing, dan alur simpan aktif/nonaktif yang sesungguhnya. Tes katalog membandingkan kartu publik Guest, Member dan VIP serta akses per tindakan. Bukti browser, workflow, Vercel dan main SHA dicatat pada PR integrasi.

Di Lunar Control dari HP, gunakan Management Tools, buka **Sinkronkan Tool**, tinjau daftar, lalu konfirmasi. Tool baru masuk nonaktif. Buka tiap entri yang siap dipublikasikan lalu pilih **Aktif** dan **Simpan** melalui editor katalog. Sinkronisasi ulang sesudah berhasil menunjukkan daftar kosong. Validasi rilis ini memakai fixture, bukan akun atau baris produksi.

## Item yang ditahan

- **AM Premium satu tahun.** ID katalog Asu alightpremium pada main donor b4b14f40693d3d6e1a02d3061e033a40b8c98e2f mengarah ke AM Send & Verif. Jalur tersebut dapat mengakui pengiriman dan verifikasi magic link. Respons verifikasi secara eksplisit menyatakan status langganan tidak diperiksa. Audit lama provider XIYU juga mencatat providerVerified false. Belum ada kontrak resmi atau izin gateway yang membuktikan pemberian entitlement 12 bulan kepada pengguna Lunar. Integrasi ini tidak mendaftarkan ID atau meneruskan kredensial autentikasi ke gateway tersebut. [Handler donor](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/lib/am-send-verif.js) · [Audit donor](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/docs/audits/alight-premium-provider-quota.md)
- **Crypto Market online.** CoinLore mendokumentasikan penggunaan web app tanpa key dan endpoint market yang relevan. Implementasi belum dimulai ketika prioritas beralih ke integrasi. Input dan analisis OHLCV lokal existing tetap tersedia. [Kontrak CoinLore](https://www.coinlore.com/cryptocurrency-data-api)
- Tidak ada migrasi atau perubahan konfigurasi database/produksi dalam batch ini. Integrasi provider yang sudah ada mengikuti izin, akun pengguna, kuota dan flag mereka.
