# LIFE · Kalibrasi probabilitas keterlibatan AI

## A. Lingkup

LIFE tetap menggunakan ID `ai-image-detector`, route katalog dan akses Member Lunar, serta Web Worker offline. Perubahan berasal dari `3a65147` dengan branch `fix/life-calibrated-detector`.

## B. Model dan data

`assessImageOrigin()` sebelumnya memanggil prototipe kompatibilitas tanpa model tervalidasi. Prototipe eksperimen adalah statistik jarak dan *compatibility rank*. Model baru menggunakan regresi logistik L2, dengan slope dan intercept dikalibrasi melalui log-loss pada partisi kalibrasi yang terpisah. Regresi kedua memperkirakan probabilitas penyuntingan **bersyarat** pada keterlibatan AI. Perkalian dengan probabilitas AI menghasilkan probabilitas suntingan dan generasi yang jumlahnya sama dengan probabilitas keterlibatan AI.

Setiap kelompok sumber mendapat bobot total satu pada fit dan kalibrasi. Rata-rata dan skala fitur dipelajari di train. Standardisasi memakai mean train untuk koordinat yang tidak tersedia. Pemeriksaan sinyal menolak gambar terlalu kecil, area tampak terlalu sedikit, sinyal wajib tidak lengkap, atau vektor di luar persentil dukungan kalibrasi. Metadata, deklarasi software, dan label sumber tidak masuk fitur model. LIFE tetap membaca metadata asli sebagai detail, tanpa menganggapnya bukti autentik.

LIFE memakai 19 masukan numerik dari FFT, DCT, wavelet Haar, entropi, residual dan autokorelasi, tekstur LBP, konsistensi tepi, diskontinuitas blok, dan distribusi warna. Dataset dan Worker memakai normalisasi yang sama ke sRGB, sisi terpanjang 512, komposit di atas putih, JPEG kualitas 0,86. Detail forensik memakai raster analisis. Dimensi asal, transparansi dan provenance tetap dibaca dari input asli. Worker menjalankan satu ekstraksi fitur per gambar. Koefisien regresi dihasilkan dari gambar nyata berlabel. Tidak ada bobot kategori yang diisi secara manual.

| Partisi | Fotografi | Ilustrasi manusia | AI-generated | AI-edited |
| --- | ---: | ---: | ---: | ---: |
| Train | 8 | 10 | 6 | 2 |
| Kalibrasi | 23 | 25 | 19 | 23 |
| Test independen | 21 | 14 | 9 | 12 |

Dua ilustrasi anime manusia berasal dari karya Commons oleh Kasuga dan Niabot. Keduanya hanya digunakan untuk pengujian. Grup COCO meliputi foto asli dan turunannya. Tidak ada sourceId, keluarga generator, atau byte gambar identik yang melintasi partisi. Sumber dan lisensi utama berasal dari manifest terdahulu. Delapan foto train memakai representasi arsip COCO 2017 dari ID gambar yang sama, dengan SHA-256 berbeda yang dicatat di receipt. Satu foto test gagal diunduh karena HTTP 429 dan dihitung sebagai kasus tanpa estimasi. [Manifest sumber](corpus/manifest.json) · [Receipt fitur, hash, dan tambahan anime](corpus/probability-observations.json)

## C. Berkas

- Model, normalisasi, fit, kalibrasi, dan penilaian berada di `src/tools/ai-image-detector/origin/`.
- Worker tetap menangani decode, pengukuran dan prediksi. UI mengutamakan dua persentase, kesimpulan dan keandalan. Detail teknis dapat dibuka.
- `scripts/life-fit-probability.ts` mereproduksi model dari receipt. `scripts/life-evaluate-corpus.ts` mendukung pengukuran ulang dari bitmap berlabel di direktori privat.
- Tes browser memakai `24 Color Beach Ball`, Openclipart 132883, 10binary, CC0-1.0. File test ini berasal dari test independen dan tidak dipakai untuk fit. [Sumber fixture](https://openclipart.org/132883/24-color-beach-ball)

## D. Reproduksi dan batas

```sh
node --experimental-strip-types scripts/life-fit-probability.ts docs/research/life/corpus/probability-observations.json
node --experimental-strip-types scripts/life-fit-probability.ts docs/research/life/corpus/probability-observations.json --model
```

Untuk mengukur ulang pixels, gunakan manifest lama dan gabungkan informasi hash serta referensi baru pada receipt. Abaikan entri dengan unduhan gagal bila tidak tersedia. Simpan setiap aset sebagai `<id>.image` dan jalankan `scripts/life-evaluate-corpus.ts manifest.json 5173 --probability` terhadap Vite setempat. Renderer kalibrasi memakai Chromium 161.0.8219.4. Perbedaan decoder, codec, re-encoding, sumber kamera, dan distribusi generator dapat mengubah hasil.

Korpus kecil, kelas suntingan hanya memiliki dua contoh train, dan anime hanya dua karya test. Model memprediksi keterlibatan AI menurut distribusi korpus ini. Angka tersebut tidak menetapkan otentisitas, proporsi piksel AI, jenis generator, maupun prevalensi pada populasi pengguna. **Di subset fotografi, 15 dari 20 foto yang berhasil diukur terindikasi AI pada ambang 50%.** UI menandai keandalan **rendah**. Tidak ada keputusan otentisitas otomatis.

## E. Database

Tidak ada perubahan pada Supabase, membership, registry, ID, atau konfigurasi produksi.

## F. Pengujian

| Metrik held-out pada ambang 50% | Keterlibatan AI | AI-edited bersyarat pada gambar AI |
| --- | ---: | ---: |
| Estimasi / kandidat | 55 / 56 | 21 / 21 |
| False positive | 19 | 3 |
| False negative | 5 | 3 |
| Precision | 45,7% | 75,0% |
| Recall | 76,2% | 75,0% |
| Brier score | 0,2251 | 0,2177 |
| Brier baseline prior dari kalibrasi | 0,2432 | 0,2455 |
| Expected calibration error, lima bin tetap | 0,1544 | 0,1474 |

Ambang penerimaan sebelum evaluasi mencakup coverage ≥60%, balanced accuracy >50%, Brier di bawah prior kalibrasi, dan ECE ≤0,18. Keduanya memenuhi ambang pada benchmark. Tingkat false positive keseluruhan 55,9% pada hasil yang terukur membuat estimasi ini berkeandalan rendah. [Metrik lengkap per kategori dan bin](corpus/probability-results.json)

## G. Bukti tampilan

Playwright Chromium menguji akses katalog, Worker offline, estimasi komplementer, rincian dua kelas AI, dan abstention terhadap gambar kecil. Bukti mobile dan desktop tersedia pada artefak workflow Chromium.

## H. Git dan rilis

Integrasi [PR #53](https://github.com/akidwush/Lunar-tools/pull/53) dengan [PR #52](https://github.com/akidwush/Lunar-tools/pull/52) menyelesaikan konflik pada token launcher dan stylesheet LIFE. Hasil estimasi, rincian yang dapat dibuka, dan progres menggunakan kontrol dan warna netral bersama. Tes Chromium memeriksa hasil dan rincian yang terbuka, selain alur Worker offline. Pemeriksaan integrasi menemukan animasi lepas ketukan sempat mengecilkan tombol rincian. Rincian LIFE mempertahankan target sentuh 44 px selama ketukan dan pembukaan. Model, evaluasi, dan status pendaftaran default nonaktif tetap mengikuti revisi kalibrasi. Status build dan browser tersedia pada tab Checks PR. Android dan iOS fisik belum diuji.
