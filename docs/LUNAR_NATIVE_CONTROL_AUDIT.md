# Audit kontrol browser Lunar

Baseline `d3e4abb37d07120a20ecb1dd3c8c092e8dca4c0a`. Pada Android, mengetuk Gaya di Lunar AI Image membuka pemilih layar penuh milik browser. Mengubah `appearance` pada elemen select hanya mengatur tampilan pemicu. Pemilih yang muncul saat diketuk masih milik browser.

## Dropdown yang dipindahkan

Inventaris dihitung dari JSX pada baseline. Seluruh 82 pemicu di 30 berkas diganti dengan `LunarSelect` dan `LunarOption`. Nilai, urutan, opsi nonaktif, kondisi yang tergantung model, dan pengiriman form mengikuti kontrol sebelumnya. Picker memakai panel bawah pada layar sempit atau perangkat sentuh dan panel berjangkar pada desktop. Daftar mendukung sentuhan, scroll, panah, Home/End, pencarian huruf, Enter, Escape, dan penutupan dari luar panel. Fokus kembali ke pemicu. Elemen select tersembunyi hanya menjembatani form bernama atau wajib dan tidak dapat menerima fokus pengguna.

| Area | Berkas UI | Jumlah |
| --- | --- | ---: |
| Admin Tools | `src/admin/Admin.tsx` | 3 |
| Admin Website/Pengumuman/Feedback | `src/admin/Platform.tsx` | 4 |
| Feedback publik | `src/platform/PublicPages.tsx` | 1 |
| Lunar AI Image | `ai-image/ToolPage.tsx` | 1 (komponen dipakai beberapa field) |
| AI Video | `ai-video/ToolPage.tsx` | 4 |
| Anime Discover | `anime-discover/ToolPage.tsx` | 4 |
| Anime Layer Splitter | `anime-layer-splitter/ToolPage.tsx` | 1 |
| Avatar Studio | `avatar-studio/ToolPage.tsx` | 2 |
| BMKG | `bmkg/ToolPage.tsx` | 1 |
| Document AI | `document-ai/AnalysisPanel.tsx`, `document-ai/ToolPage.tsx` | 3 |
| HTML → Video | `html-video/ToolPage.tsx` | 4 |
| Image to PNG | `image-to-png/ToolPage.tsx` | 2 |
| Motion 2D | `motion-2d/ToolPage.tsx` | 15 |
| OCR Intel | `ocr-intel/ToolPage.tsx` | 2 |
| PDF Lab | `pdf-lab/PageOrganizer.tsx`, `pdf-lab/ToolPage.tsx` | 4 |
| Placeholder Studio | `placeholder-studio/PromptPanel.tsx`, `placeholder-studio/ToolPage.tsx` | 9 |
| Prompt Studio | `prompt-studio/ToolPage.tsx` | 2 |
| QR Generator | `qr-generator/ToolPage.tsx` | 4 |
| Smart Cutout | `smart-cutout/ToolPage.tsx` | 1 |
| Space Explorer | `space-explorer/ToolPage.tsx` | 1 |
| SVG → Alight XML | `svg-to-alight-xml/ToolPage.tsx` | 1 |
| Text 2D | `text-2d/ToolPage.tsx` | 5 |
| Auto PDF | `text-to-pdf/ToolPage.tsx` | 2 |
| Text to Vector | `text-to-vector/ToolPage.tsx` | 3 |
| Virus Scan | `virus-scan/ToolPage.tsx` | 1 |
| Web Enkripsi | `web-encryption/ToolPage.tsx` | 1 |
| Win Rate | `winrate-calculator/ToolPage.tsx` | 1 |

Jalur tool pada tabel menggunakan prefiks `src/tools/`. Acuan visual berasal dari token `--launch-*` milik dashboard Lunar. Tes browser menggunakan interaksi dengan combobox, bukan pemanggilan perubahan langsung pada elemen tersembunyi.

## Kontrol lain

| Kontrol | Lokasi | Hasil |
| --- | --- | --- |
| Warna bawaan, 9 lokasi | Avatar Studio, Motion 2D, Placeholder Studio, QR Generator, Text 2D, Text to Vector | Dialog Lunar untuk HEX dan kanal RGB. Warna baru diterapkan setelah dikonfirmasi. |
| Tanggal dan waktu, 3 lokasi | Admin Pengumuman serta Pengguna/VIP | Field teks tanggal dan menit dengan format yang ditampilkan dan validasi tanggal. Jadwal pengumuman memakai waktu lokal dan perpanjangan VIP tetap memakai UTC. |
| Kontrol video native, 2 lokasi | Pratinjau website admin serta hasil HTML → Video | Tombol putar/jeda, posisi dan suara Lunar. Kontrol AI Video yang sudah kustom dan banner publik pasif dipertahankan. |
| Kotak centang dan input angka | Tool dan editor admin | Semantik input dan keyboard dipertahankan. Admin mengikuti filled control Lunar dan spinner browser disembunyikan. Mode kontras paksa bisa memakai tanda centang dari sistem. |
| Pencarian | Management Tools dan Pengguna, dashboard | Tombol hapus Lunar menggantikan tombol clear WebKit saat tersedia. Dashboard sudah memiliki tombol sendiri. |
| Unggah dan unduh | Route tool yang menerimanya | Tombol unggah Lunar memakai elemen file tersembunyi atau transparan untuk membuka pemilih OS melalui gestur pengguna. Unduhan tetap menghasilkan berkas asli. |
| Radio dan dialog JavaScript | JSX aplikasi | Audit tidak menemukan radio terlihat atau pemanggilan browser alert/confirm/prompt pada alur aplikasi. |
| Antarmuka OS dan browser | Pemilih berkas, keyboard, izin, password manager, keamanan dan penyimpanan unduhan | Tetap dikelola OS/browser. UI dari halaman pihak ketiga dan iframe yang berisi dokumen pengguna berada di luar kontrol aplikasi. |

## Bukti browser

Tes AI Image membuka tool dari dashboard menggunakan fixture Member dan memeriksa nilai serta urutan semua opsi Gaya, ketukan, scroll, tipe huruf, Escape, fokus, backdrop, dan pilihan hasil. Tes seluruh route menggunakan daftar manifest aktual serta menolak select, pemilih warna/tanggal native, dan media native yang terlihat. Tes QR memeriksa pembatalan, nilai warna dan koreksi pada hasil aktual, dan hasil MP4 diuji dengan kontrol aplikasi. Sesi owner dan pengguna memakai fixture. Tidak ada panggilan Puter berbayar.

Tampilan sebelum perubahan tersedia dari [artefak browser pada baseline](https://github.com/akidwush/Lunar-tools/actions/runs/53138547501/artifacts/18401881267) dan tangkapan layar Android yang dilaporkan pengguna. Tangkapan layar hasil pengujian disimpan di artefak CI `lunar-browser-screenshots` pada `ai-image/pemilih-gaya-*.png`. Pengujian Chromium dengan emulasi sentuh bukan pengujian Android fisik.

Perubahan ini terisolasi pada UI dan tes. Mesin, API, data produksi, konfigurasi lingkungan, autentikasi, akses, dan registry tidak perlu diubah.
