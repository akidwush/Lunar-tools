# Audit dan refactoring UI seluruh tool Lunar

## Scope dan baseline

Basis audit adalah `origin/main` pada `3a65147e418f9495d39269992b7ad2b02adc2558`. [PR aturan #51](https://github.com/akidwush/Lunar-tools/pull/51) diperiksa pada `aa1c9a5ca6847836a864eddb6ffbbd9c9e7187c2`. `AGENTS.md` dan `AgentUI.md` di cabang ini memuat aturan dari kedua commit dokumentasi #51. `Agentools.md` dan `ANTI_GIMMICK.md` juga dibaca. Seluruh perubahan dikerjakan di worktree terpisah pada `refactor/universal-tool-ui-ux`.

Yang direvisi adalah **29 dari 29 workspace** dalam [registry frontend](../src/tools/registry.ts) dan [manifest server](../server/tools/manifest.ts). Audit mencakup komponen React, CSS tool dan global, deklarasi inline, class Tailwind, pseudo-element kontrol, serta layar yang dibuka melalui boot aplikasi dengan katalog fixture. Registry dan manifest tetap sama.

## Akar masalah dan perbaikan

- Warna launcher semula terscope pada dashboard; halaman tool mewarisi aksen ungu global. Token warna dan radius launcher dipindahkan ke scope yang dapat dipakai semua route. Tombol utama memakai peran putih launcher, tombol sekunder memakai bidang abu-abu lingkaran launcher, dan aksi toolbar ImageZoom dapat memakai bidang panel. Hasil pengambilan gambar dashboard 390 dan 1440 px identik sebelum dan sesudah.
- CSS lintas tool dan CSS setiap tool menata kontrol yang sama dengan aturan berbeda. `tool-controls.css` sekarang memiliki aturan tunggal untuk isi, ukuran sentuh, select dan indikator panah, input angka, cek/radio, slider, upload, accordion, fokus, hover, selected dan disabled. `local.css` menangani layout formulir dan keluaran. `image-workspace.css` menangani geometri area kerja gambar. Aturan tombol, bingkai, dan field duplikat di stylesheet tool dihapus di sumbernya. Dua belas tool yang sebelumnya menampilkan tombol unggah bawaan berbagi `ToolFileInput` dengan label Lunar, focus ring yang terlihat, dan pemilih file sistem yang tetap dipakai saat diklik.
- Border, hover berlatar gradien, dan bayangan lama mengaburkan hierarki. Spacing, isi, dan tipografi menggantikannya. Garis pembanding, titik rig, penanda seleksi, checkerboard transparansi, dan outline fokus keyboard tetap fungsional. Warna proyek, swatch, serta media ekspor tetap merupakan data pengguna.
- SVG → Alight XML memakai preview fit-contain sebelum pengaturan di HP dan dua kolom pada layar lebar. Tool menggunakan kembali `ImageZoom` dan `useImagePreview` untuk zoom, pan, dan fit. Perubahan tampilan tidak ikut menentukan resolusi, FPS, atau durasi ekspor. Auto Trace menyisakan satu handle pembanding yang bisa digerakkan lewat pointer dan keyboard. Slider zoom tetap mengatur pembesaran.

## Checklist registry

Semua route di bawah memakai awalan `/#/tools/`. Untuk file UI, jalur standar adalah `src/tools/<route>/ToolPage.tsx`; pengecualian Auto Trace ditulis di tabel. **L** = layout `shared/local.css` dan kontrol `shared/tool-controls.css`. **I** = `shared/image-workspace.css` dan kontrol bersama. **S** = `styles.css` milik tool. Auto Trace memakai stylesheet tersendiri dengan kontrol bersama.

Kolom **B/U** mencatat jumlah elemen yang terdeteksi memiliki border atau rona ungu pada **baseline 390 px** di area konten tool. Metrik dapat tumpang tindih. Nilai nol berarti tidak terdeteksi pada state itu. Audit kode dan refactor shared tetap berlaku di setiap baris. **M/D** berarti route sesudah refactor diperiksa di Chromium pada semua lebar wajib dan ditangkap pada 390/1440 px. Sebagian uji hasil memakai fixture provider.

| Route | File UI/CSS dan komponen | B/U | Area kerja, responsivitas, kontrol | Perbaikan / pemeriksaan |
| --- | --- | ---: | --- | --- |
| `auto-trace` | `AutoTrace.tsx`, `CompareCanvas.tsx`, `auto-trace.css` | 16/36 | Stage raster/SVG, tab, zoom, area unggah. Range pembanding duplikat dilepas; handle tetap interaktif. | Layout dan CSS langsung, M/D dan ekspor/riwayat |
| `image-upscale` | I + S, ImageZoom, upload gambar | 4/5 | Fit sumber, kontrol zoom/pan, split untuk membandingkan dua hasil. | CSS langsung, M/D dan HD4 fixture |
| `prompt-studio` | L, varian/form prompt dan keluaran | 16/1 | Form berpasangan dan teks panjang, tanpa canvas. | Shared, M/D dan ekspor prompt |
| `crypto-market` | L + S, formulir dan hasil tabel | 4/1 | Tabel hasil scroll lokal, tanpa canvas. | CSS langsung, M/D dan OHLCV fixture |
| `qr-generator` | L, form QR dan preview SVG | 7/1 | Rasio QR dan swatch warna hasil dipertahankan. | Shared, M/D dan buat QR |
| `html-video` | L + S, textarea source dan preview | 9/1 | Layout preview mengikuti media. Resolusi dan render sandbox tetap milik engine. | CSS langsung, M/D dan MP4/preview |
| `image-to-png` | L, pilih gambar dan preview asli/hasil | 5/1 | Gambar fit-contain, kontrol numerik berpasangan. | Shared, M/D dan konversi lokal |
| `ai-image-detector` | L + S, upload, progres, rincian LIFE | 3/5 | Progres dan pesan tetap terlihat. Hasil angka mengikuti engine. | CSS langsung, M/D dan uji LIFE |
| `morse` | L, pilihan operasi dan output | 4/1 | Textarea dan output panjang, tanpa canvas. | Shared, M/D dan konversi teks |
| `password-generator` | L, pilihan dan output | 2/1 | Checkbox dan panjang input berukuran sentuh. | Shared, M/D dan keluaran |
| `placeholder-studio` | L, form ukuran/warna dan preview | 14/2 | Output fit-contain, palet gambar terpisah dari UI. | Shared, M/D |
| `pdf-lab` | L, upload dokumen dan mode | 3/0 | Target file/aksi dan form sempit, tanpa canvas yang perlu diubah. | Shared, M/D dan regresi engine |
| `anime-layer-splitter` | L, upload PSD dan pilihan unduh | 2/0 | Aksi hasil dan akses pendamping. | Shared, M/D dan handoff PSD ke Motion 2D |
| `remove-bg-editor` | L + S, canvas, mask, toolbar dan opsi | 12/13 | Stage mengikuti aspek gambar dan mempertahankan checker serta penghapus. | CSS langsung, M/D dan edit/ekspor |
| `remove-bg` | I + S, ImageZoom dan canvas/preview alpha | 6/5 | Fit sumber, zoom, hasil alpha dan handoff editor. | CSS langsung, M/D dan inferensi lokal/fixture |
| `svg-to-alight-xml` | L + S, ImageZoom, settings, layers | 22/28 | Preview portrait utuh, panel desktop, canvas dulu di HP. | Layout langsung, M/D dan tiga ekspor XML |
| `text-2d` | L + S, tipografi canvas/preview, font dan timeline | 11/2 | Dimensi preview mengikuti konfigurasi proyek, timeline tetap. | CSS langsung, M/D dan ekspor Alight |
| `text-to-pdf` | L, editor teks dan preview dokumen | 12/2 | Output dokumen/unduh, field layout berpasangan. | Shared, M/D dan ekspor PDF |
| `quote-generator` | L + S, teks, sorotan dan preview | 4/1 | Gambar quote tetap fit-contain dengan aspek output. | CSS langsung, M/D dan JPG |
| `text-to-vector` | L + S, upload font, preview dan ekspor | 13/1 | Preview vektor dan keluaran XML/SVG. | CSS langsung, M/D serta dua format unduh |
| `winrate-calculator` | L + S, mode dan hasil | 6/1 | Hasil numerik berjenjang dan mode FF/ML tanpa canvas. | CSS langsung, M/D dan dua mode |
| `smart-cutout` | L + S, viewport sumber, titik seleksi, hasil | 2/0 | Fit mempertimbangkan lebar dan tinggi sumber. Titik, zoom dan mask tetap. | Layout langsung, M/D dan WASM lokal |
| `avatar-studio` | L + S, konfigurasi dan preview transparan | 12/1 | Checker netral serta ekspor avatar. | CSS langsung, M/D dan render/unduh |
| `motion-2d` | L + S, canvas, rig, layer, timeline, ekspor | 2/0 | Stage memakai ukuran dinamis, mempertahankan pan, pinch, rig, dan kontrol ekspor. | CSS langsung, M/D dan impor/edit/ekspor |
| `motion-control` | L + S, filter dan direktori | 17/0 | Tautan eksternal hanya terbuka dari tindakan pengguna. | CSS langsung, M/D dan alur direktori |
| `virus-scan` | L + S, input mode dan laporan | 4/1 | Temuan setempat dan file/URL, tanpa canvas. | CSS langsung, M/D dan laporan fixture |
| `web-encryption` | L, form operasi dan textarea | 6/1 | Source dan hasil tetap berupa teks lokal. | Shared, M/D dan round trip |
| `space-explorer` | L + S, filter dan arsip | 3/1 | Foto mempertahankan aspek sumber, hasil tidak dipaksa crop 3:2. | CSS langsung, M/D dan NASA fixture |
| `bmkg` | L, form lokasi dan artikel prakiraan | 4/1 | Artikel tanpa border dekoratif, tetap terbaca saat wrap di HP. | CSS/Tailwind langsung, M/D dan BMKG fixture |

## Bukti visual dan ekspor

Tangkapan layar di bawah diambil dari Chromium pada aplikasi yang berjalan. Keadaan sama pada kedua versi, termasuk fixture SVG portrait 180×260 dan daftar layer terbuka.

| Viewport | Sebelum | Sesudah |
| --- | --- | --- |
| 390 px | [SVG mobile sebelum](evidence/universal-ui/alight-390-before.jpg) | [SVG mobile sesudah](evidence/universal-ui/alight-390-after.jpg) |
| 1440 px | [SVG desktop sebelum](evidence/universal-ui/alight-1440-before.jpg) | [SVG desktop sesudah](evidence/universal-ui/alight-1440-after.jpg) |

Galeri lokal di `/workspace/lunar-universal-evidence/{before,after}` berisi 58 capture tool per revisi plus dua dashboard per revisi. Sampel DOM di kedua lebar berisi 592 temuan node gabungan pada baseline dan 0 sesudahnya. Skrip menandai border, rona ungu, bayangan, gradien dekoratif, dan kontrol yang terlalu pendek. Cek Playwright di repo menambah verifikasi isi berdasarkan token aktual dan target 44×44 px, serta mencakup header route. Angka tersebut mencakup state yang diuji, bukan representasi semua data atau browser.

Ekspor SVG diuji lewat browser di kedua revisi dengan ukuran 360×520, 60 FPS, 3000 ms, dan edit nama layer. Hasil Maximum Fidelity (1643 byte), Color Groups (3284 byte), dan Small Patch Cleanup (1409 byte) memiliki hash SHA-256 berpasangan yang sama setelah menormalkan `modifiedTime` yang dibangkitkan saat unduhan. [Bukti hash per mode](evidence/universal-ui/svg-parity.json).

## Validasi dan batas pengujian

- TypeScript aplikasi, tool server, dan kompilasi server lulus. Suite lokal mencatat 243 tes unit/regresi dan 15 tes integrasi HTTP lulus. Production build Vite dan pemeriksaan keamanan terhadap aset build lulus. Build ditulis ke RAM disk sementara karena ruang disk Cloud terbatas. Validasi Docker Compose juga lulus.
- Sebelas tes Chromium lokal lulus untuk matriks route dan SVG, serta empat tes Auto Trace lulus. Chromium menguji route pada 320, 360, 390, 412, 430, 768, 844 dan 1440 px. Regresi SVG mencakup upload terlarang, preview, zoom/fit, perubahan opsi, pengaturan layer, dan download. Regresi Auto Trace mencakup keyboard handle pembanding tunggal serta riwayat download.
- Regresi browser tambahan lulus untuk preview/MP4 HTML to Video, HD4 fixture, inferensi Remove BG lokal beserta hasil ke editor, Remove BG V4 fixture, Smart Cutout WASM, dan navigasi katalog. Motion 2D lulus sebelum dan sesudah untuk pinch, pan, pemasangan sendi, undo, file rig, dan rekaman kompatibel. Uji Motion 2D juga membuka pemilih file sistem lewat field Lunar yang baru.
- Pengujian awal Motion 2D menemukan satu perbedaan pembulatan koordinat setelah border viewport dilepas. Tes kini memproyeksikan tap layar aktual ke dokumen fixture 160×180 dan mengecek kedua sumbu. Kode rig dan geometri dokumen tetap sama. Assertion SVG untuk border picker lama diperbarui menurut standar baru. Pemeriksaan parity ekspor awal menemukan timestamp yang berbeda sebagaimana desain converter; perbandingan yang menormalkan timestamp memberikan hasil identik.
- Chromium memakai viewport emulasi dan fixture izin. HP fisik, IME Android sebenarnya, Safari/iOS, dan backend provider hidup berada di luar pengujian ini. Fixture provider tidak menghasilkan klaim kualitas provider. Uji alur akses, admin, Motion 2D, serta engine existing mengikuti rangkaian workflow browser repositori.
- [Draft PR #52 ke main](https://github.com/akidwush/Lunar-tools/pull/52) terbuka. Hasil CI untuk head aktif dan artifact screenshot tercantum pada [tab Checks](https://github.com/akidwush/Lunar-tools/pull/52/checks). Daftar Vercel pada cabang ini kosong saat pemeriksaan setelah PR dibuka.

## File, isolasi dan rilis

- `src/public/launcher.css` dan `src/styles.css` berbagi token dashboard dan melepas styling workspace global lama. `src/platform/motion/interactions.css` menjaga feedback lama pada launcher dan menyerahkan workspace pada kontrol netral.
- `src/tools/shared/{tool-controls.css,local.css,image-workspace.css,image-preview.tsx,tool-file-input.tsx}` mengonsolidasikan CSS kontrol, layout formulir, dan toolbar viewport. CSS komponen pada tabel berubah di direktori tool terkait. Perubahan markup terbatas pada Auto Trace, CompareCanvas, SVG XML, Smart Cutout, prakiraan BMKG, dan penggunaan ulang field upload pada 12 tool.
- `tests/{local-browser.spec.ts,auto-trace-browser.spec.ts,tool-ui-assertions.ts}` memeriksa aturan visual dan mempertahankan assertion fungsi. Bukti dan laporan ditambahkan di `docs/`. Tidak ada file engine, migrasi, dependency, atau API yang ditambah/dihapus.
- `vercel.json` memberi pengecualian deploy hanya pada cabang refactor. Konfigurasi branch produksi dan gate yang sudah ada tetap sama. Perubahan ini tidak mengubah algoritma, output yang dihitung engine, autentikasi, entitlements, Supabase, atau katalog. Scope PR khusus UI workspace. Penggabungan dan deployment menunggu persetujuan pemilik.
