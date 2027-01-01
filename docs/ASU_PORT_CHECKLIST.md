# Status port Asu ke Lunar Tools

## Audit batch workspace offline

Asu `b4b14f40693d3d6e1a02d3061e033a40b8c98e2f` memiliki 53 ID tool di konfigurasi sumber. Baseline Lunar `cf6edcc91adb2924f7d9363051a970b983fc223e` memiliki 30 entri manifest dan 26 pemetaan langsung dari Asu. Manifest menunjukkan kemampuan aplikasi, sedangkan status produksi tetap mengikuti katalog. [Konfigurasi Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/assets/config.js) · [Manifest Lunar](https://github.com/akidwush/Lunar-tools/blob/cf6edcc91adb2924f7d9363051a970b983fc223e/server/tools/manifest.ts)

| Status | ID Asu | Hasil audit |
| --- | --- | --- |
| Sudah tersedia untuk fungsi utama | `avatarstudio`, `bmkg`, `spaceexplorer`, `autopdf`, `svgalight`, `imagevectorizer`, `smartcutout`, `textvector`, `pwgen`, `morse`, `quotegenerator`, `qrgen`, `motioncontrol`, `webencryption` | Registry dan implementasi sudah ada. Tidak ada port ulang di batch ini. |
| Sudah tersedia, verifikasi provider terpisah | `aiimage`, `removebg`, `bigjpg-nexora` | AI Image Puter ada dari PR #57. PR #59 untuk validasi output besar masih terpisah. Remove BG dan Perbesar Gambar 4x sudah punya route. Tidak ada perubahan provider atau entitlement dalam batch ini. |
| Parsial atau masih ditinjau | `motion2d`, `htmlvideo`, `virusscan`, `placeholderstudio`, `text2d`, `promptgenerate`, `cryptomarket` | Workspace lokal sudah ada. Sisa subset HTML/runtime, konten Style FX, lookup dan provider dijelaskan di bawah. Mode Prompt Placeholder sedang di PR #58. |
| Parsial, diperluas di batch ini | `animelayers`, `pdflab` | Snapshot, pemulihan pilihan, dan pratinjau komposit PSD dengan zoom/pan. PDF Lab memperlihatkan pengurutan, pengeluaran/pemulihan dan rotasi per halaman yang sudah didukung worker. Renderer thumbnail PDF dan editor HD PSD donor di luar subset. |
| Parsial lewat Win Rate | `fftools`, `mltools` | Kalkulator yang berjalan lokal sudah ada. Panel lookup dan pencarian script masih di luar batch. |
| Belum ada, menunggu sumber dan hak distribusi | `comicreader`, `socialdownloader`, `textfxanimation`, `trimpath`, `logoanimate`, `text3d`, `winquotes`, `nokiamsg`, `animegallery` | Hak materi, desain atau template belum terverifikasi. Implementasi lokal tanpa pasangan aset itu juga belum membuktikan paritas. |
| Belum ada, menunggu provider atau persetujuan penggunaan | `aivideo`, `elevenlabs`, `presetfinder`, `documentai`, `ocrintel`, `ipintel`, `webintel`, `alightpremium`, `fotolink`, `getcode` | Sesi, kuota, biaya, penggunaan data, entitlement atau batas target belum dikonfirmasi untuk route baru. |
| Di luar cakupan | `sertifikat`, `ektp`, `fakelobby`, `fakeovo`, `safelinku`, `ttquote` | Materi tiruan atau akses yang memerlukan izin. |

Delta Asu dari `d7ebeee` ke `b4b14f4` menyentuh Anime Layer Splitter. Lunar mempertahankan snapshot bytes yang sama dengan preview dengan transfer buffer setelah worker selesai membaca layer. Folder fixture memeriksa file PSD 22 layer yang sumbernya hilang setelah preview. PDF Lab memakai kontrak organizer yang sudah ada untuk menyalurkan pilihan halaman ke engine. [Delta Asu](https://github.com/akidwush/Asu-memek-work-bangsat/compare/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f...b4b14f40693d3d6e1a02d3061e033a40b8c98e2f) · [UI PDF Lab Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/pdf-lab/src/workspace.js)

PR #58 dan #59 tetap terpisah. Batch ini tidak menambah ID, tidak mengubah default Member/nonaktif, dan memakai katalog, registry, worker serta file picker Lunar yang sudah ada. Ringkasan berikut menyimpan konteks historis port sebelumnya.

### Laporan implementasi batch

| Area | Berkas | Alasan |
| --- | --- | --- |
| PSD | `src/tools/anime-layer-splitter/{ToolPage,CompositePreview}.tsx`, `engine.ts`, `worker.ts`, `fixture.ts` | Pisahkan snapshot ekspor, pemulihan pilihan, dan komposit dengan data thumbnail tersendiri. Fixture multi-layer memeriksa ekspor ketika sumber hilang. |
| PDF | `src/tools/pdf-lab/{ToolPage,PageOrganizer}.tsx` | Sambungkan aksi per halaman ke kontrak worker lama. Engine PDF dan format ekspornya tetap sama. |
| Interaksi | `src/tools/shared/image-preview.tsx`, `src/platform/motion/useDeliberateButtonTap.ts`, `src/App.tsx` | Gunakan satu pengenal tap untuk toolbar zoom dan navigasi Lunar. Chromium dapat mengirim pointer release tanpa click setelah geser. Klik mouse, keyboard dan pembaca layar mengikuti handler yang sama. |
| Pengujian | `src/tools/local-engines.test.ts`, `tests/local-browser.spec.ts` | Periksa byte PSD/ZIP dan hasil PDF sesudah aksi katalog, bukan hanya state komponen. |
| Dokumentasi | `docs/tools/{anime-layer-splitter,pdf-lab}.md`, laporan ini | Catat batas port, cakupan pengujian, dan inventaris donor. |

Validasi lokal lulus untuk TypeScript frontend dan server, build produksi Vite, 15 uji engine, 16 uji integrasi server, dan 11 uji Chromium. Percobaan pertama mendapati tombol fit kehilangan click sesudah geser. Uji regresi akhir mereproduksi gestur dan memeriksa kanvas kembali ke 100%. Satu run desktop sempat terinterupsi reload Vite ketika laporan diedit. Run ulang tanpa edit lulus.

Pratinjau memakai stage, token dan toolbar Lunar yang sudah tersedia. Tidak ada dependency baru. Tidak ada perubahan skema, SQL, hak akses, konfigurasi provider, katalog, atau produksi. Pembaca PSD dan encoder PNG menggunakan algoritma lama.

Skenario lokal memakai file fixture sintetis dan sesi katalog mock yang sama dengan suite Lunar. Bukti browser disimpan oleh workflow **Auto Trace browser checks** sebagai artifact `lunar-browser-screenshots`. Berkas baru meliputi `local/psd-snapshot-{390,1440}.png` dan `local/pdf-organizer-{390,1440}.png`. Uji layout memeriksa 360, 390, 412, dan 1440 px. Android fisik dan rendering thumbnail halaman PDF berada di luar verifikasi ini.

Branch `feat/offline-psd-pdf-workspaces` ditinjau terpisah terhadap `main`. SHA head, status CI, artifact dan Preview dicatat di PR agar hasilnya terkait dengan revisi yang diuji.

## Riwayat port sebelumnya
Katalog Asu `d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f` memuat **53 ID** di `assets/config.js`. Sepuluh ID di daftar pensiun berada di luar hitungan dan cakupan port. Baseline Lunar `5de00854f2dc1367bce035d282ddec4507a6e519` memuat **22 ID**.

## Sudah tersedia di baseline

- [x] `motion2d` → Motion 2D. Anggaran framebuffer adaptif Asu untuk pratinjau di ponsel dan kanvas besar, batas render 60 FPS, dan laporan benchmark pratinjau 10 detik.
- [x] `avatarstudio` → Avatar Studio
- [x] `virusscan` → Virus Scan
- [x] `bmkg` → BMKG Indonesia
- [x] `spaceexplorer` → Space Explorer
- [x] `autopdf` → Auto PDF. Unduhan bernama tersedia di browser tanpa viewer PDF inline.
- [x] `pdflab` → PDF Lab
- [x] `svgalight` → SVG → Alight XML
- [x] `imagevectorizer` → Auto Trace
- [x] `smartcutout` → Smart Cutout
- [x] `placeholderstudio` → Placeholder Studio
- [x] `textvector` → Text to Vector
- [x] `pwgen` → Password Generator
- [x] `morse` → Morse Code
- [x] `removebg` → Remove BG
- [x] `bigjpg-nexora` → Perbesar Gambar 4x
- [x] `quotegenerator` → Quote Generator Lunar, kutipan monokrom dengan sorotan dan unduhan JPG. [Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/config.js#L822) · [Lunar](https://github.com/akidwush/Lunar-tools/blob/5de00854f2dc1367bce035d282ddec4507a6e519/docs/tools/quote-generator.md)
- [x] `qrgen` → QR Generator
- [x] `animelayers` → Anime Layer Splitter. ZIP pemulihan memuat PNG di `layers/`, rekaman lengkap, dan status tiap layer. CRC dibaca per bagian agar PNG besar tidak disalin utuh ke buffer kedua. Fallback Asu mendukung PSD hingga 8 MiB pada browser tanpa Worker, dengan anggaran piksel lebih kecil.

Tiga ID Lunar lainnya adalah `image-to-png`, `remove-bg-editor`, dan `winrate-calculator`. Dukungan PSD 16-bit dan pemilih layer yang bisa dicari menambah kemampuan pada ID yang sudah ada.

## Tersedia di main sejak PR #36

- [x] `motioncontrol` → `motion-control`. Direktori lokal dengan tautan ke provider yang dipilih pengguna. [PR #30](https://github.com/akidwush/Lunar-tools/pull/30)
- [x] `webencryption` → `web-encryption`. Port format arsip V2 dan impor V1 serta V2. Dekripsi dilakukan lokal melalui tool dengan hasil berupa source HTML. [PR #32](https://github.com/akidwush/Lunar-tools/pull/32)
- [x] `htmlvideo` → `html-video`. Port parsial. Canvas2D/WebGL dan komposisi dokumen HTML/CSS/SVG offline, dengan clock deterministik untuk timer, CSS Animation, WAAPI, dan SMIL. Ekspor sampai 12 detik pada 12–60 FPS dengan preset 1080 × 1920 dan 1080 × 1080. Runtime eksternal dan audio masih di luar subset. [PR #34](https://github.com/akidwush/Lunar-tools/pull/34)
- [x] `text2d` → `text-2d`. Port parsial. Sepuluh preset numerik native dengan Noto Sans OFL, termasuk Bounce Move, Random In & Out, kurva timing dan pengacakan berbenih, serta 30 palet dan warna per layer. TTF/OTF pengguna didukung di pratinjau dan referensi XML. Style FX dan pustaka font sumber masih menunggu izin aset. [PR #35](https://github.com/akidwush/Lunar-tools/pull/35)

PR #36 masuk ke `main` di `3895b18` dengan 26 ID. Manifest lanjutan memuat 28 ID, termasuk 25 pemetaan Asu dan tiga tool khusus Lunar. [PR #31](https://github.com/akidwush/Lunar-tools/pull/31) menambah ekspor PSD 16-bit dan [PR #33](https://github.com/akidwush/Lunar-tools/pull/33) menambah pencarian layer pada tool yang sudah tersedia.

## Suite FF dan ML

- [ ] `fftools` · Panel sumber adalah Search, Stats, Ban Check, Winrate, dan Stalk. Winrate sudah tersedia di `winrate-calculator` sebagai mode jumlah kemenangan. Umur akun dan target likes dihitung di dalam normalisasi data lookup, tanpa alat masukan manual di suite. [Panel FF](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/apps/ff-tools/index.html#L11) · [Engine FF](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/apps/ff-tools/engine.js#L132)
- [ ] `mltools` · Panel sumber adalah Script ML, Winrate, dan Stalk MLBB. Winrate sudah tersedia di Lunar sebagai mode persentase. Umur akun dan ringkasan profil berasal dari respons lookup. [Panel ML](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/apps/ml-tools/index.html#L19) · [Engine ML](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/apps/ml-tools/engine.js#L175)

Win Rate adalah satu-satunya panel lokal di kedua suite. Sisa panel masuk cakupan provider eksternal atau pencarian script yang dikecualikan dari batch. [Kalkulator Lunar](https://github.com/akidwush/Lunar-tools/blob/5de00854f2dc1367bce035d282ddec4507a6e519/docs/tools/winrate-calculator.md)

## Menunggu hak aset atau validasi sumber

- [ ] `comicreader`, `socialdownloader` · Konten pihak ketiga memerlukan sumber dan hak akses atau penggunaan yang sah.
- [ ] `textfxanimation` · `generateXml` mengambil XML preset dari `XML_B64` lalu mengganti teks, referensi font, palet, dan judul. Font Noto dapat mengganti font, tetapi preset itulah yang menyimpan layer dan keyframe efek. [Engine Text FX](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/vendor/nexora/text-fx-animation-engine.js#L98)
- [ ] `trimpath` · Engine menghitung spacing dan stagger, lalu menempatkan `TRIMPATH_LETTERS`. Data glyph memuat path, mask, dan keyframe Drawing Progress. Outline dari font OFL hanya memasok geometri dan metrik. SVG biasa juga belum membawa rangkaian mask dan stroke yang dianimasikan sumber. [Engine Trimpath](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/vendor/nexora/trimpath-engine.js#L664) · [Data glyph](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/vendor/nexora/trimpath-letters.js)
- [ ] `logoanimate` · Engine menyambung `template-head.xml`, `template-textblock.xml`, dan `template-tail.xml`. Bagian head merujuk PNG internal yang namanya tidak ditemukan pada tree Asu. PNG pengguna dapat menjadi media, sedangkan timing, hierarki, dan efek masih berasal dari template. [Engine Logo Animate](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/js/features/nexora/logo-engine.js#L9) · [Referensi media](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/data/nexora/logo/template-head.xml#L8)
- [ ] `text3d` · Layout dan timing dapat dihitung terpisah, tetapi jalur Flip, Right, Popup, Group, dan Offset semuanya memulai ekspor dari scene atau layer XML preset. Pratinjau shadow CSS tidak menghasilkan efek atau keyframe Alight. [Ekspor 3D Text](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/vendor/nexora/3d-engine.js#L744) · [Pratinjau](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/vendor/nexora/3d-engine.js#L184)

Tree Asu yang diperiksa mempunyai pemberitahuan lisensi untuk beberapa dependency terpisah. Izin distribusi untuk koleksi template dan glyph animasi di atas belum terverifikasi. Tidak ada port baru yang bisa diuji pada cakupan tersisa ini.

## Menunggu kontrak provider atau akses yang disetujui

- [ ] `winquotes`, `nokiamsg` · Render gambar melalui NexaDev dan memakai desain yang perlu izin.
- [ ] `presetfinder` · Pencarian TikTok melalui TikWM.
- [ ] `aiimage`, `aivideo` · Puter bergantung pada sesi dan kuota pengguna.
- [ ] `animegallery`, `elevenlabs` · Galeri bergantung pada sumber gambar. Studio suara bergantung pada provider dan hak atas suara.
- [x] `promptgenerate` → `prompt-studio`. Compiler asli menyusun prompt gambar dan video dari blueprint yang diisi pengguna. Analisis referensi dan pembuatan blueprint otomatis masih menunggu konfigurasi Gemini. [Dokumentasi](tools/prompt-studio.md)
- [ ] `documentai` · Ringkasan, ekstraksi semantik, dan tanya jawab menunggu model dan konfigurasi server.
- [x] `cryptomarket` → `crypto-market`. Engine analisis OHLCV berjalan lokal dengan data 15 menit, 1 jam, dan harian dari pengguna. Katalog pasar, trending, dan metrik global masih menunggu kontrak provider. [Dokumentasi](tools/crypto-market.md)
- [ ] `ocrintel`, `ipintel`, `webintel` · Masing-masing bergantung pada OCR.Space, IPinfo, dan PageSpeed untuk perilaku referensi.
- [ ] `alightpremium` · Akses layanan dan entitlement premium.
- [ ] `fotolink` · Penyimpanan dan publikasi foto pengguna memerlukan kontrak penyedia.
- [ ] `getcode` · Permintaan ke situs eksternal memerlukan batas target dan kebijakan akses yang sesuai.

## Di luar cakupan port ini

- [ ] `sertifikat`, `ektp`, `fakelobby`, `fakeovo` · Generator yang dapat menghasilkan materi tiruan atau dokumen menyesatkan.
- [ ] `safelinku` · Fitur bypass tautan.
- [ ] `ttquote` · Generator chat TikTok tiruan. [Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/config.js#L1426)
