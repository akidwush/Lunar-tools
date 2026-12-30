# LIFE Phase 01 · Benchmark dan robustness

## Benchmark Node

Linux x64 6.18.64, Node v22.24.0 pada AMD EPYC 7763 64-Core Processor. Kontainer memiliki kuota 2 vCPU dan batas memori cgroup 8 GiB. Fixture benchmark RGBA deterministik, opaque, tanpa byte file. Tiap ukuran memakai subprocess baru dan tiga analisis berurutan atas buffer yang sama. Waktu analisis mencakup task boundary untuk pembatalan. Peak RSS adalah high-water mark proses Node, termasuk VM dan alokasi yang tidak tercakup estimasi engine. Tidak ada angka Android fisik atau ukuran bundle LIFE yang diukur.

| Ukuran | Pertama (ms) | Median (ms) | Peak RSS (MiB) | Estimasi engine (MiB) | Patch | Valid | Tidak tersedia | Deterministik |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| 256 × 256 | 1557.1 | 621.4 | 119.1 | 8.25 | 0 | 191 | 0 | ya |
| 512 × 512 | 1623.0 | 1014.6 | 119.0 | 9.00 | 4 | 891 | 8 | ya |
| 1024 × 1024 | 1953.0 | 1953.0 | 123.5 | 12.00 | 4 | 891 | 8 | ya |
| 2048 × 2048 | 1815.3 | 1815.3 | 135.6 | 24.00 | 4 | 891 | 8 | ya |
| 4096 × 4096 | 3447.4 | 3447.4 | 182.4 | 72.00 | 4 | 891 | 8 | ya |

Median per modul dalam ms. Penjumlahan median tiap modul tidak sama dengan median total. Kolom 256 tidak memakai patch tambahan.

| Modul | 256 | 512 | 1024 | 2048 | 4096 |
| --- | ---: | ---: | ---: | ---: | ---: |
| autocorrelation | 16.6 | 31.1 | 67.9 | 73.4 | 43.4 |
| color-and-overview | 130.6 | 99.6 | 309.2 | 629.5 | 2123.7 |
| compression | 73.3 | 6.4 | 11.6 | 4.5 | 4.4 |
| dct | 15.9 | 14.7 | 26.3 | 48.4 | 77.1 |
| edges | 133.2 | 243.7 | 250.0 | 100.5 | 104.1 |
| entropy | 4.6 | 4.4 | 13.0 | 5.0 | 3.7 |
| frequency | 191.0 | 114.7 | 300.0 | 149.0 | 124.1 |
| metadata | 0.1 | 0.1 | 0.2 | 0.1 | 0.3 |
| patch-sampling | — | 11.6 | 15.0 | 13.5 | 13.8 |
| residual | 104.3 | 115.9 | 173.8 | 114.6 | 135.3 |
| residual-spatial | 28.8 | 62.8 | 94.8 | 79.8 | 65.4 |
| texture | 88.2 | 71.7 | 146.5 | 60.7 | 36.9 |
| wavelet | 35.0 | 19.0 | 36.9 | 11.5 | 8.0 |

Color-and-overview dominan pada 4096² karena seluruh piksel dipindai. FFT, residual dan tekstur tetap terbatas oleh luas overview dan patch. JIT/warm-up dan penjadwalan memengaruhi hasil, termasuk variasi nonmonoton 1024–2048. Setiap ukuran memberi kontrak fitur identik di tiga percobaan setelah mengeluarkan performance.

Batas sisi dan opsi memori rendah mengembalikan `RESOURCE_LIMIT` dan `RESOURCE_LIMIT`. Pembatalan terjadwal saat scan 256² mengembalikan `ABORTED` setelah 41.0 ms pada pengukuran instrumentasi. Waktu itu mencakup pembuatan fixture dan awal scan.

## Editing sintetis

Fixture ilustrasi berwarna 192 × 128 dengan tekstur deterministik pada sepertiga kiri. Resize bilinear 75%, crop ber-offset x11/y7, rotasi tepat 90° tanpa interpolasi, brightness +19, contrast ×1.2, Gaussian 3×3, unsharp 0.65, alpha 0/0.5/1 dan kuantisasi byte kelipatan 64. Kolom spektrum tinggi adalah fraksi band AC tinggi dan grid X adalah rasio diskontinuitas native fase 0 terhadap fase lain.

| Varian | Entropi Y′ | Densitas tepi | SD residual | LBP uniform | Spektrum tinggi | Grid X | Opaque | Tidak tersedia |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| original | 3.96293 | 0.03049 | 0.02657 | 0.84273 | 0.00480 | 1.04177 | 1.00000 | 0 |
| resizeBilinear75 | 3.94695 | 0.04113 | 0.01953 | 0.84073 | 0.00322 | 0.95348 | 1.00000 | 0 |
| cropOffset | 3.90707 | 0.04514 | 0.02957 | 0.84478 | 0.01646 | 0.88636 | 1.00000 | 0 |
| rotate90 | 3.96293 | 0.03049 | 0.02657 | 0.84273 | 0.00480 | 0.89748 | 1.00000 | 0 |
| brightness19 | 3.93673 | 0.03045 | 0.02588 | 0.84273 | 0.00451 | 1.03553 | 1.00000 | 0 |
| contrast1p2 | 3.96437 | 0.03275 | 0.03093 | 0.84273 | 0.00449 | 1.03398 | 1.00000 | 0 |
| gaussianBlur | 3.74925 | 0.03246 | 0.00701 | 0.91094 | 0.00010 | 1.01523 | 1.00000 | 0 |
| unsharp0p65 | 4.30544 | 0.02861 | 0.03979 | 0.82481 | 0.01031 | 1.05909 | 1.00000 | 0 |
| alphaMask | 1.54757 | 0.03175 | 0.01932 | 1.00000 | tidak tersedia | 1.14042 | 0.50000 | 67 |
| quantize64 | 1.59985 | 0.04799 | 0.03066 | 0.92331 | 0.00572 | 1.13723 | 1.00000 | 0 |

Rotasi mempertahankan entropi Y′ pada nilai precision Float64 untuk fixture ini. Kuantisasi menurunkan entropi, sementara blur menurunkan dan unsharp meningkatkan SD residual. Mask alpha membuat beberapa fitur spasial tidak tersedia. Spektrum tinggi dan grid X berfluktuasi ketika area, ukuran atau arah berubah. Entropi yang tetap pada rotasi tidak menunjukkan generalisasi lintas konten.

## Codec browser

Chromium lokal memakai canvas untuk encode dan createImageBitmap untuk decode. Kontrol PNG di-encode dua kali dengan kecocokan piksel eksak. JPEG pertama memakai quality .94 dan tahap kedua meng-encode piksel hasilnya pada quality .50. File hanya berada di browser lokal; tabel JPEG terbaca dari header byte hasil encoder.

| Varian | Byte | DQT pertama | Entropi Y′ | Densitas tepi | SD residual | LBP uniform | Spektrum tinggi | Grid X |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| pngReencoded | 7360 | — | 3.96293 | 0.03049 | 0.02657 | 0.84273 | 0.00480 | 1.04177 |
| jpeg94 | 7119 | 2 | 4.51888 | 0.03049 | 0.02727 | 0.77180 | 0.00502 | 1.04473 |
| jpeg94to50 | 2433 | 16 | 4.48421 | 0.03133 | 0.01990 | 0.82590 | 0.00301 | 1.64167 |

Re-encoding PNG mempertahankan nilai fitur pada ketelitian yang ditampilkan. JPEG .94 dan .94→.50 menggeser entropy, residual dan grid X. DQT dan perubahan fitur tidak membuktikan double JPEG atau asal gambar. Temuan negatif mencakup sensitivitas rasio energi dan sebagian fitur yang hilang akibat mask.

Energy GLCM adalah akar ASM, sehingga keduanya redundan secara aljabar. DCT band fractions dan rasio high/low juga berbagi pembilang/penyebut. Pertimbangkan redundansi ini pada evaluasi berikutnya. Tes sintetis ini tidak mengukur akurasi deteksi.

## Reproduksi

```sh
node --experimental-strip-types src/tools/ai-image-detector/tests/benchmark.ts
node --experimental-strip-types --test src/tools/ai-image-detector/tests/robustness.test.ts
```

Jalankan `npm run dev -- --port 5173` pada terminal terpisah, lalu `npx playwright test tests/life-codec-browser.spec.ts` dengan Chromium Playwright yang sudah tersedia.
