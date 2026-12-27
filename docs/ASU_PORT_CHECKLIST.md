# Status port Asu ke Lunar Tools

Katalog Asu `d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f` memuat **53 ID** di `assets/config.js`. Sepuluh ID di daftar pensiun berada di luar hitungan dan cakupan port. Baseline Lunar `5de00854f2dc1367bce035d282ddec4507a6e519` memuat **22 ID**.

## Sudah tersedia di baseline

- [x] `motion2d` → Motion 2D
- [x] `avatarstudio` → Avatar Studio
- [x] `virusscan` → Virus Scan
- [x] `bmkg` → BMKG Indonesia
- [x] `spaceexplorer` → Space Explorer
- [x] `autopdf` → Auto PDF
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
- [x] `ttquote` → Quote Generator Lunar
- [x] `qrgen` → QR Generator
- [x] `animelayers` → Anime Layer Splitter

Tiga ID Lunar lainnya adalah `image-to-png`, `remove-bg-editor`, dan `winrate-calculator`. Dukungan PSD 16-bit dan pemilih layer yang bisa dicari menambah kemampuan pada ID yang sudah ada.

## Batch review

- [ ] `motioncontrol` → `motion-control`. Implementasi sudah ada di #28 dan dibawa ke PR berbasis `main` karena merge sebelumnya masuk ke branch perantara.
- [ ] `webencryption` → `web-encryption`. Port format arsip V2 dan impor V1 serta V2. Dekripsi dilakukan lokal melalui tool dengan hasil berupa source HTML.

Kedua port dapat menaikkan jumlah gabungan manifest menjadi 24 ID setelah review dan merge.

## Menunggu hak aset atau validasi sumber

- [ ] `htmlvideo` · Editor dan bundel runtime memuat komponen pihak ketiga. Perlu memastikan seluruh dependensi dan keluaran WebGL/MP4 dapat dipindahkan dengan atribusi serta isolasi runtime.
- [ ] `fftools`, `mltools` · Suite memakai aplikasi tertanam terpisah. Win Rate yang sudah ada hanya mencakup satu fungsi terkait.
- [ ] `comicreader`, `socialdownloader` · Konten pihak ketiga memerlukan sumber dan hak akses atau penggunaan yang sah.
- [ ] `quotegenerator` · Aplikasi tertanam berbeda dari `ttquote` yang sudah tersedia.
- [ ] `text2d`, `text3d`, `textfxanimation`, `trimpath`, `logoanimate` · Preset/XML, font, metrik glyph, dan template perlu izin yang jelas untuk distribusi.

## Menunggu kontrak provider atau akses yang disetujui

- [ ] `winquotes`, `nokiamsg` · Render gambar melalui NexaDev dan memakai desain yang perlu izin.
- [ ] `presetfinder` · Pencarian TikTok melalui TikWM.
- [ ] `aiimage`, `aivideo` · Puter bergantung pada sesi dan kuota pengguna.
- [ ] `animegallery`, `elevenlabs` · Galeri bergantung pada sumber gambar. Studio suara bergantung pada provider dan hak atas suara.
- [ ] `promptgenerate`, `documentai` · Mode produksi bergantung pada model dan konfigurasi server.
- [ ] `cryptomarket` · CoinGecko untuk market data dan jalur analisis tersendiri.
- [ ] `ocrintel`, `ipintel`, `webintel` · Masing-masing bergantung pada OCR.Space, IPinfo, dan PageSpeed untuk perilaku referensi.
- [ ] `alightpremium` · Akses layanan dan entitlement premium.
- [ ] `fotolink` · Penyimpanan dan publikasi foto pengguna memerlukan kontrak penyedia.
- [ ] `getcode` · Permintaan ke situs eksternal memerlukan batas target dan kebijakan akses yang sesuai.

## Di luar cakupan port ini

- [ ] `sertifikat`, `ektp`, `fakelobby`, `fakeovo` · Generator yang dapat menghasilkan materi tiruan atau dokumen menyesatkan.
- [ ] `safelinku` · Fitur bypass tautan.
