# Lunar Tools · production workspace overhaul

## A. Ruang lingkup dan revisi

- Base `7c044099202eb88bb6ee47442c2c4f23b4932c94` di `main`.
- Branch `fix/lunar-production-workspace-overhaul`.
- SHA final implementasi `5e8d5bcf017d8b6588f28ff6e35f24a289e516c8`. Commit berikutnya menambahkan laporan, bukti visual, dan koreksi assertion katalog.
- [PR #50](https://github.com/akidwush/Lunar-tools/pull/50) menuju `main` untuk review. Deployment produksi membutuhkan merge dengan persetujuan pemilik.

## B. Temuan dan perbaikan

| Area | Akar masalah yang diperiksa | Perbaikan dan status |
| --- | --- | --- |
| HD4 | Mode Vercel memilih HD4. Capability tetap bergantung pada izin operator dan URL/protokol yang valid. Endpoint capability produksi mengembalikan 403 untuk sesi anonim, sehingga nilai lingkungan produksi belum dapat dibaca. | PASS kontrak adapter PNG/JPEG dan validasi dimensi melalui fixture. BLOCKED eksekusi live terbaru karena Vector Ink mengembalikan 429 untuk PNG. Percobaan berhenti sebelum JPG. BLOCKED aktivasi dan pengujian produksi dengan sesi sah karena Cloud tidak menyediakan akses konfigurasi proyek Vercel. |
| Workspace | Padding shell, padding kartu, frame di dalam kartu, dan tinggi viewport yang tetap menyusutkan area kerja. Editor lama sudah mempertahankan rasio raster, tetapi viewport bersama memakai pembatas tinggi yang terlalu kecil. | Editor memakai sekitar 67 dVH untuk raster yang sudah dimuat. Stage dan kontrol dipisahkan. Kamera tetap terpisah dari resolusi bitmap dan mask. Pan/pinch melalui mode Geser kanvas. Sentuhan kedua membatalkan edit kuas yang sedang berlangsung. |
| Banner | Player lama dimulai dengan atribut muted dan hanya mencoba play sekali. Pergantian filter pencarian melepas player. | Mencoba play bersuara, fallback pada NotAllowedError, dan mengaktifkan suara saat ada interaksi tepercaya yang sesuai. Native controls tetap mendukung pause dan volume. Banner inline, loop, menghormati reduced motion, pause saat tidak terlihat, dan menghentikan playback saat dilepas. |
| Verifikasi akses | Tampilan lama mencampur string status backend, pesan generik, dan teks loading tanpa pembeda fokus. | Orbital Lunar selama permintaan berlangsung, pembatalan request saat keluar, transisi singkat untuk akses sah, status penolakan spesifik, dan retry untuk error. Otorisasi server tetap menjadi sumber keputusan. |
| SVG → Alight XML | Upload langsung memanggil converter dan hanya menampilkan hasil layer. | Worker memvalidasi sumber untuk preview sebelum konversi. SVG ditampilkan melalui Blob URL sebagai gambar terisolasi. SVG yang aman namun memicu batasan converter dapat dipratinjau dengan pesan batasan. XML tetap diproses oleh converter yang ada terhadap file asli. |
| Anti-gimmick | Beberapa pintasan halaman publik dan daftar Terakhir digunakan menggandakan tujuan di layar yang sama. | Kebijakan root wajib dirujuk semua panduan agen. Navigasi dan daftar ganda disederhanakan. |

### Kontrak HD4 yang diperiksa

Donor `akidwush/dika-nexora-ganteng` pada `db0caaa9` memuat blob `854d9e7`, `970e1d3`, dan `7b77566` untuk tiga file yang dirujuk. Callable resmi memakai HTTPS POST JSON `{"data":{"image":"<base64 raster asli>"}}`, dengan `Accept` dan `Content-Type` JSON. Contoh donor tidak mint token. Lunar memakai bearer hanya jika operator mendapat token resmi. Kedua sisi menangani bentuk `result` atau `data`, objek atau JSON terbungkus, dan mengekstrak `image.b64_json` atau `image.base64`. Lunar menyaring redirect, membatasi ukuran dan waktu, memeriksa signature MIME serta dimensi raster, dan mengembalikan skala terukur. Pemeriksaan akses, batas konkurensi, dan batas layanan tetap berlaku. [Konfigurasi produksi yang diperlukan](tools/image-upscale-hd4.md#vercel-production)

### Inventaris workspace

| Tool atau permukaan | Pembatas yang diperiksa | Keputusan |
| --- | --- | --- |
| HD4, Remove BG, Editor Latar | Shell, frame, tinggi bersama, fit asli, touch events, koordinat masker | Lebarkan shell, hapus frame dekoratif, perbesar stage dan beri batas tersendiri pada editor. |
| Auto Trace | Stage SVG interaktif, before/after, wrapper glass | Ratakan kartu di sekitar stage dan beri ruang shell lebih besar. Pertahankan pembanding dan kontrol zoom. |
| Motion 2D | Canvas mengikat lebar ke tinggi viewport tanpa menyesuaikan rasio projek | Hitung lebar maksimum sesuai rasio projek. Pertahankan handle dan resolusi internal. Thumbnail pemilih layer tetap kecil karena hanya identifikasi. |
| HTML → Video | Canvas/WebGL, batas statis 420 px, preview berada setelah seluruh form | Pindahkan media ke atas kontrol setelah hasil tersedia dan pakai tinggi dinamis. Resolusi encode mengikuti pengaturan. |
| Smart Cutout, Animasi Teks 2D, SVG → Alight XML | Mask canvas, SVG preview, batas tinggi/lebar | Buka ruang viewport dan pertahankan proporsi sumber, brush cursor, serta gestur. |
| Anime Layer Splitter, Avatar Studio, Image to PNG, Placeholder Studio, QR Generator, Quote Generator, Space Explorer, Auto PDF dan Text to Vector | Preview, hasil gambar, media, atau frame baca | Permukaan hasil bersifat baca atau ekspor. Tidak diperlakukan sebagai kanvas brush dan tidak dipaksa memakai tinggi editor. |

### Inventaris kontrol yang dipangkas

| Elemen | Lokasi | Rute atau handler | Fungsi | Keputusan |
| --- | --- | --- | --- | --- |
| Semua Tools | Tile katalog Home | `openAll` → `#/all-tools` | Buka katalog penuh | Hapus tile. Navigasi bawah Tools menjadi kontrol kanonis di Home. |
| Akun | Header Home | `openMenu` → `#/menu` | Buka halaman Saya | Hapus pintasan header. Navigasi Saya dan swipe yang dapat diakses tetap tersedia. |
| Unduhan | Pintasan halaman Saya | `navigate('history')` | Buka riwayat | Hapus pintasan yang mengulang item Riwayat Unduhan. Tab aktivitas Unduhan hanya menampilkan aktivitas ringkas. |
| Detail/Masuk dan baris unduhan | Kartu Keanggotaan dan ringkasan Unduhan pada halaman Saya | `navigate('profile')`, `navigate('login')`, `navigate('history')` | Membuka layar yang juga tersedia dari menu utama | Sisakan menu utama sebagai kontrol dan tampilkan data ringkas sebagai teks. |
| Tool yang baru dipakai | Kategori dan Terakhir digunakan pada layar Semua Tools | `openTool(id)` → `#/tools/<id>` | Buka workspace | Tampilkan sekali pada tampilan semua kategori. Filter kategori tetap memasukkan tool itu. |
| Home, Kembali, Tutup | Navigasi dan header rute | `navigate` / `closeAll` | Pulihkan konteks layar atau katalog | Pertahankan untuk konteks berbeda. |
| Engine, ekspor, modal, dropdown, toolbar | Workspace dan pengaturan | Registry dan handler tool yang ada | Operasi, parameter, dan output | Pertahankan kontrol yang mengubah hasil atau konteks. Validator registry menolak ID ganda. |

## C. Berkas

- Routing, akses, banner, dan navigasi di `src/App.tsx`, `src/auth/client.ts`, `src/public/{catalog.ts,Dashboard.tsx,ToolPage.tsx,launcher.css}`, dan `src/styles.css`.
- Kanvas di `src/tools/{auto-trace.css,shared/image-workspace.css,html-video,motion-2d,remove-bg-editor,smart-cutout,svg-to-alight-xml,text-2d}`. Converter inti XML dan algoritma engine gambar tetap digunakan.
- Tests di `server/tools/image-upscale/hd4.test.ts`, `tests/{local-browser.spec.ts,platform-browser.spec.ts}`, dan fixture nada PCM sintetis yang di-encode AAC dalam `tests/fixtures/banner-tone.mp4`.
- Kebijakan dan dokumentasi di `ANTI_GIMMICK.md`, `AGENTS.md`, `AgentUI.md`, `Agentools.md`, `docs/tools/image-upscale-hd4.md`, dan laporan ini.

## D. Arsitektur dan risiko

ID/rute kanonis tetap menggunakan manifest dan registry. Zoom, pan, pointer, dan gesture bergantung pada ukuran stage saat ini. Ukuran raster internal editor serta data mask tersimpan pada worker, terpisah dari CSS. Risiko tersisa meliputi perbedaan kebijakan audio antarbrowser, kasus sentuh Android fisik, dan pembatasan quota Vector Ink. Katalog dan workspace memakai fixture untuk regresi browser. Native controls dan Blob URL tetap bergantung pada dukungan browser.

## E. Database dan deployment

Tidak ada SQL, migrasi, data produksi, atau environment provider yang diubah. Vercel Production perlu `HD4_PROVIDER_AUTHORIZED=true`, URL kosong untuk endpoint bawaan, protokol kosong atau `callable`, dan token server-only hanya jika diterbitkan Vector Ink. Nilai produksi tidak dapat dikonfirmasi dari Cloud ini. Respons HTTP HEAD media produksi yang diamati dari Cloud adalah 503. Codec dan audio media produksi belum dapat dikonfirmasi. File uji lokal terverifikasi H.264 + AAC.

## F. Pengujian

- PASS 14 tes kontrak HD4 lokal. Keluaran JPEG dan PNG provider diuji lewat fixture; pengujian live terbaru berbeda.
- PASS TypeScript lokal, 16 tes converter SVG/registry, pemeriksaan batas sumber dan secret, serta Core CI pada commit implementasi awal. Satu putaran Chromium mencatat 81 lulus dan satu assertion lama masih menghitung tile navigasi yang dihapus. Assertion baru memverifikasi sebelas tile dan satu navigasi kanonis. Hasil head akhir tersedia pada pemeriksaan PR. [Core CI implementasi awal](https://github.com/akidwush/Lunar-tools/actions/runs/52546850158)
- PASS Chromium lokal untuk kasus akses, SVG, media fallback, video compositing, serta viewport 320 px pada putaran terarah. Pengujian ulang pada perubahan mencegah sapuan dua jari yang tidak sengaja, menunjukkan SVG aman yang tidak dapat dikonversi, dan menguji audio. Ketiganya lulus. Playwright mengontrol penolakan `NotAllowedError` untuk cabang fallback, lalu mengukur video nyata. Pengujian sebelumnya mencatat 429 dari callable nyata.
- NOT TESTED Safari/WebKit, perangkat Android fisik, isi audio produksi, dan benchmark FPS atau memori.
- BLOCKED provider live setelah 429 serta pemeriksaan autentikasi produksi dan perubahan lingkungan Vercel.

## G. Bukti sebelum dan sesudah

Tangkapan layar aplikasi Chromium dengan input yang sama di viewport 390 px. Visual HD4 menunjukkan input fixture, tanpa klaim live pada UI. Banner memakai media sintetis. HTML → Video memakai fixture komposisi yang sama pada pengujian sebelumnya dan terbaru.

| Tampilan | Sebelum | Sesudah |
| --- | --- | --- |
| HD4 | [Sebelum](evidence/workspace-overhaul/before-image-upscale.png) | [Sesudah](evidence/workspace-overhaul/after-image-upscale.png) |
| Editor Latar | [Sebelum](evidence/workspace-overhaul/before-remove-bg-editor.png) | [Sesudah](evidence/workspace-overhaul/after-remove-bg-editor.png) |
| HTML → Video | [Sebelum](evidence/workspace-overhaul/before-html-video.png) | [Sesudah](evidence/workspace-overhaul/after-html-video.png) |
| Banner | [Sebelum](evidence/workspace-overhaul/before-banner.png) | [Sesudah](evidence/workspace-overhaul/after-banner.png) |
| Verifikasi akses | [Sebelum](evidence/workspace-overhaul/before-access.png) | [Sesudah](evidence/workspace-overhaul/after-access.png) |
| SVG sebelum konversi | [Sebelum](evidence/workspace-overhaul/before-svg.png) | [Sesudah](evidence/workspace-overhaul/after-svg.png) |
| Katalog | [Sebelum](evidence/workspace-overhaul/before-catalog.png) | [Sesudah](evidence/workspace-overhaul/after-catalog.png) |

## H. Git dan status rilis

Tidak ada merge atau promosi ke produksi. PR membawa implementasi, fixture, dan bukti visual. Status rilis HD4 tetap diblokir oleh akses konfigurasi dan respons kuota provider terbaru.
