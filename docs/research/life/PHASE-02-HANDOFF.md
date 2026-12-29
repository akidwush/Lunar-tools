# Handoff LIFE ke Phase 02

Kontrak Phase 01 adalah `LifeReport` dari `analyzeImage` melalui `src/tools/ai-image-detector/index.ts`. `engineVersion` 0.1.0, `phase` 1, `classification` selalu `not_evaluated`. Kunci fitur stabil adalah pasangan `scale/id` bersama versi metodenya. Nilai berupa scalar atau vektor numerik kecil. Status `unavailable` membawa alasan dan tidak memiliki nilai. Struktur lain memuat metadata dan status, peringatan, koordinat dan ukuran skala, coverage dan timing. Konsumen yang menguji kesamaan hasil mengeluarkan `performance` dari pembandingan.

## Fitur tersedia

- Warna sumber berbobot alpha, sRGB, RGB linear, luminance, Y′CbCr, kovariansi, korelasi, clipping dan dynamic range.
- Spektrum asli serta residual, radial/angular/bands, slope, flatness, anisotropy, peak dan band ratios.
- DCT dekode ulang, indikator grid 8 px, DW Haar hingga tiga level, residual umum, autocorrelation, histogram entropi, LBP, GLCM, dan deskriptor tepi.
- Container JPEG/PNG/WebP, tabel dan sampling JPEG, sebagian EXIF dan XMP, tekstual PNG, dan carrier provenance yang belum diverifikasi.

## Kondisi reliabilitas

| Sinyal | Kondisi yang perlu dibawa ke evaluasi |
| --- | --- |
| Spektrum dan wavelet | Crop, Hann, bentuk plane, rasio box, alpha dan fokus subjek. Wavelet butuh plane opaque; FFT butuh crop opaque. Odd boundary dapat mengubah detail yang sangat halus. |
| Noise dan tajam | Residual mengandung kontur serta cacat kompresi. Riwayat sharpening/denoise mengubah keduanya. Fitur tidak mengidentifikasi sensor. |
| JPEG/grid | Sampling DQT/SOF adalah tabel/frame awal. DCT hitung ulang bukan koefisien asli. Fase masker mungkin bergeser dari kisi file akibat EXIF/crop. |
| Korelasi dan entropi | Permukaan konstan, area kecil dan bin kosong perlu ditangani sebagai status, sesuai jenis pengukuran. Pengukuran berbeda bila formula pooling atau preprocessing berubah. |
| Metadata | Isi bisa dimodifikasi. C2PA carrier tidak memvalidasi klaim. Format/dimensi yang berbeda dari fixture decoder memberi peringatan. |
| Ilustrasi | Wavelet, LBP, energi spektral dan residual dipengaruhi gaya, proses rasterisasi, noise tambahan, region datar, pola berulang dan edit. |

Jika Phase 02 kelak disetujui, buat dataset dengan provenance yang dibuktikan terpisah. Pisahkan sumber dan turunan edit dalam split, kelompokkan generator yang tidak terlihat, dan laporkan tiap kelas seni/jenis kamera/riwayat kompresi. Uji distribusi status unavailable sebelum imputasi. Kurangi fitur yang eksak redundan seperti energy GLCM vs akar ASM. Ukur lagi memori dan respons Worker di Android fisik. Tetapkan protokol abstain/ambang kualitas dan metrik final dari dataset yang sah. Tidak ada penggabungan bukti, kalibrasi atau pemilihan bobot pada Phase 01.
