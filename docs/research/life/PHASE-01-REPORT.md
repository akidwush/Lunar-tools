# Laporan LIFE Phase 01

## A · Scope

Fondasi matematis offline untuk fitur gambar. Preview, UI production, model inference, classifier, kalibrasi dan perubahan basis data berada di fase lain. Status output `not_evaluated` untuk semua fixture.

## B · Audit

- Remote `akidwush/Lunar-tools`, branch asal workspace `feature/port-nexora-tools`. Baseline `origin/main` diverifikasi pada `7c044099202eb88bb6ee47442c2c4f23b4932c94` setelah fetch. Branch LIFE baru, tanpa mengambil commit proyek lain.
- Daftar worktree dan statusnya diperiksa read-only. Terdapat worktree lain dengan perubahan dan artefak lokal. Pekerjaan dibuat di worktree baru. PR aktif #15 dan #23 tetap terpisah; #47 dan #48 sudah berada dalam sejarah baseline.
- Dibaca AGENTS.md, Agentools.md, AgentUI.md, README, package dan tsconfig, Core/Browser/release workflows, Docker dan Compose serta [aturan registry](../../TOOL_REGISTRY.md). Engine `image-to-png`, `anime-layer-splitter`, `remove-bg-editor`, test `local-engines.test.ts`, registry frontend dan manifest server diperiksa.
- Engine lokal yang ada menunjukkan kontrak typed-array, pemisahan worker dan batas ukuran. Sebagian pendekatan deblock bertujuan mengubah raster, sementara LIFE mengukur diskontinuitas tanpa mengubah input. Helper tersebut tertutup dan mengukur estimand yang berbeda. Batas file, cursor dan CRC LIFE mengikuti kebutuhan parser read-only. RTL, auth, registry dan decoder lama dipertahankan.

## C · Perubahan file

- `src/tools/ai-image-detector/{index,types,engine}.ts` memberi kontrak, orkestrasi dan ekspor.
- Di `core/`, `resource-budget`, `image-validation`, `preprocessing`, `statistics` dan `color-space` mengurus alokasi, sampling serta konvensi numerik. `fft`, `frequency-analysis`, `dct`, `wavelet` dan `wavelet-analysis` mengurus transformasi. `noise-residual`, `autocorrelation`, `entropy`, `lbp`, `glcm`, `edge-analysis`, `compression-analysis`, `metadata` dan `feature-extractor` menangani keluarga fitur dan ekstraksi.
- `src/tools/ai-image-detector/tests/` memuat fixture, tes, harness Worker/codec, eksperimen editing dan benchmark. `tests/life-codec-browser.spec.ts` menjalankan harness pada Chromium lokal.
- Workflow Core dan Browser diberi langkah tes LIFE. Konfigurasi Git di `vercel.json` mematikan deployment otomatis **khusus** branch LIFE agar push review tidak menghasilkan deployment. Branch lain dan setting proyek Vercel tidak diubah.
- Dokumentasi fase dan kontrak tool ditambahkan. Tidak ada file dihapus. Manifest, registry, engine existing, Dockerfile, SQL, lockfile dan dependency npm dipertahankan.

## D · Struktur dan batas ilmiah

Kode core mengimpor typed arrays dan API JavaScript standar. Praproses, ekstraksi dan parser terpisah. Codec browser dan Worker verifikasi hanya menjadi fixture tes. Fitur yang kehilangan coverage, varians atau penyebut mengeluarkan status eksplisit. Hasil dari piksel dan metadata dibedakan. Ada parameter JPEG awal dari file asli dan DCT yang dihitung ulang dari piksel. Provenance hanya dilaporkan sebagai carrier yang belum diverifikasi.

[Riset dan sumber](PHASE-01-RESEARCH.md) · [Rumus, parameter, biaya dan pembaur](PHASE-01-MATHEMATICS.md) · [Benchmark dan robustness](PHASE-01-BENCHMARK.md)

## E · Data dan isolasi

Tidak ada database, migrasi, hak akses, deployment manual, layanan tambahan atau pengiriman gambar. Tidak ada perubahan pada worktree lain. Engine tidak diimpor oleh bundle app maupun runtime server fase ini. Tidak ada merge, perintah force push atau cleanup proyek lain.

## F · Pengujian

- 23 tes LIFE mencakup DFT dan FFT, rekonstruksi dan energi, DCT, Haar, statistik, parser, tekstur, noise, mask, batas memori, pembatalan serta determinisme.
- Rangkaian lokal gabungan berisi 105 tes LIFE dan regresi engine/registry. 15 tes integrasi HTTP dari server terkompilasi juga lulus. `tsc` frontend/server, build Vite dan `docker compose config --quiet` dijalankan.
- Chromium menguji PNG/JPEG nyata lewat codec lokal dan kesetaraan Worker dengan buffer transferable. Pengujian ini menggunakan fixture sintetis. Tidak ada pengujian produk calon classifier, dataset label kebenaran, Android fisik atau biaya bundle LIFE.
- Waktu dan peak RSS Node dipisahkan dari performa perangkat. Temuan sensitivitas serta hasil fitur yang tidak tersedia tercatat dalam laporan benchmark. Draft PR mencatat kesimpulan CI untuk SHA yang diajukan.

## G · Bukti antarmuka

Phase ini tidak mempunyai antarmuka, sehingga screenshot website tidak berlaku. Bukti jalan pengguna fase ini adalah input RGBA ke `analyzeImage`, metadata opsional dan laporan bertipe. Harness browser membaca hasil codec dan Worker tanpa halaman tool terdaftar.

## H · Git dan handoff

Branch `feat/life-phase-01-forensics-core` dari baseline di atas, dipisahkan dari main. [Draft PR LIFE](https://github.com/akidwush/Lunar-tools/pulls?q=is%3Apr+head%3Afeat%2Flife-phase-01-forensics-core) dan [CI branch](https://github.com/akidwush/Lunar-tools/actions?query=branch%3Afeat%2Flife-phase-01-forensics-core) menunjukkan commit dan status aktual. [Handoff Phase 02](PHASE-02-HANDOFF.md) menjelaskan batas kepercayaan dan kontrak. Tidak ada persetujuan merge atau mulai fase berikutnya pada laporan ini.
