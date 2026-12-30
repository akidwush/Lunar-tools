# AGEN UI & ANIMASI — LUNAR TOOLS

Seluruh agent wajib membaca dan mematuhi [ANTI_GIMMICK.md](./ANTI_GIMMICK.md) sebelum mengubah Lunar Tools.
Berlaku untuk setiap UI Lunar Tools: web, aplikasi, dashboard admin, landing page, halaman tool dan komponen. Wajib, kecuali pengguna secara eksplisit meminta sebaliknya. Instruksi tertulis pengguna menang jika konflik. Baca Agentools.md untuk arsitektur engine. Jangan mengubah algoritma, hak akses, API atau database hanya demi desain.

## 0. ATURAN MUTLAK — DASHBOARD PUBLIK DAN UI TANPA BORDER

**WAJIB untuk seluruh tools, baik lama, baru, tool editor, converter, generator, canvas, modal, panel, dan setiap state UI. Tidak ada pengecualian estetika. Ketentuan ini mengalahkan arahan desain lama yang bertentangan di dokumen ini maupun dokumentasi tool.**

### 0.1 Satu sumber warna: dashboard publik

- Dashboard publik (implementasi aktual di `src/public/Dashboard.tsx` dan `src/public/launcher.css`, bersama stylesheet global yang dipakainya) adalah satu-satunya sumber identitas visual. Audit tema yang benar-benar diterapkan, bukan screenshot lama atau asumsi branding.
- Jangan gunakan warna ungu pada UI tools. Jangan menganggap ungu sebagai aksen, primary, focus, selected, hover, gradient, atau default branding. Jika dashboard masih memiliki token aksen ungu lama, jangan salin token tersebut ke kontrol tools; audit dan gunakan peran warna netral yang memang tersedia pada dashboard (misalnya surface, text, dan primary netral launcher). Jangan menciptakan palet alternatif. Jika peran warna non-ungu yang diperlukan belum tersedia, laporkan konflik dan gunakan warna dashboard yang sesuai fungsi dengan kontras yang memadai, tanpa mengubah dashboard secara sepihak.
- Seluruh background halaman, surface, input, tombol, dropdown, tab, dialog, teks, icon, dan state interaksi mengikuti token semantik dashboard publik. Warna konten pengguna, media, hasil konversi, dan warna teknis yang merepresentasikan data bukan tema UI; jangan mengubah hasil kerja pengguna.
- Pusatkan dan gunakan kembali token aktual; token launcher yang saat ini terscope lokal perlu dibagikan lewat sumber tema bersama ketika implementasi dilakukan. Jangan sekadar merujuk variabel yang tidak tersedia di route tool, menyalin hex per tool, atau membuat tema berbeda. Perubahan warna dashboard yang sah harus ikut tercermin pada semua tools.

### 0.2 Filled controls, zero decorative borders

- Tombol utama dan sekunder harus memiliki bidang isi penuh (filled surface); bukan outline button, bukan background transparan yang hanya dibatasi garis. Warna fill dan teks mengikuti dashboard publik, bukan warna ungu atau warna baru.
- Input teks, angka, pencarian, textarea, dropdown/select, trigger upload, chip, tab, toggle, panel pengaturan, modal, kartu, toolbar, dan pembungkus canvas: hilangkan border dekoratif, termasuk border tipis 1px, outline permanen, inset stroke, ring dekoratif, pseudo-element pembentuk garis, dan box-shadow yang meniru border. Gunakan perbedaan surface, padding, jarak, dan tipografi untuk hierarki.
- Tombol ikon ringkas boleh menyatu dengan toolbar jika tetap mudah dikenali; jangan membuat kotak bergaris di sekeliling setiap ikon. State hover, active, selected, disabled dan error harus jelas melalui perubahan fill, teks, ikon atau pesan ringkas. Pertahankan indikator fokus keyboard yang terlihat, memakai warna dashboard yang non-ungu dan kontras; fokus bukan border dekoratif. Jangan menerapkan reset global yang menghapus fokus, selection, handle, mask, guide, indikator crop atau garis yang benar-benar diperlukan oleh fungsi editor.
- Area kerja/canvas adalah prioritas: hindari pembungkus bertingkat, padding berlebihan, frame dekoratif, rasio 16:9 paksa, cropping awal dan ruang kosong yang tidak perlu. Preview harus fit-contain sesuai rasio sumber pada tampilan awal, zoom/pan/fit tetap berfungsi; cropping saat zoom yang disengaja diperbolehkan. Jangan mengubah geometri, resolusi output, atau algoritma hanya untuk memperbesar tampilan.
- Mobile-first: pertahankan target sentuh minimal 44×44 px, label nyata, kontras WCAG AA, fokus terlihat, safe area, tidak overflow horizontal. Tombol aksi utama mudah dijangkau, tidak menutupi canvas atau pengaturan. Satu fungsi satu kontrol sesuai ANTI_GIMMICK.md.

### 0.3 Contoh wajib: SVG to Alight Motion XML

Nama proyek, mode konversi (Maximum Fidelity dan opsi yang sudah ada), lebar/tinggi kanvas, FPS, durasi, serta daftar layer harus menggunakan surface dashboard tanpa border dekoratif. Tombol Buat XML menggunakan fill penuh non-ungu berdasarkan primary netral dashboard. Preview tetap utuh saat fit awal; zoom minus/plus dan fit tetap berfungsi. Semua opsi, layer, nilai, validasi, dan hasil XML dipertahankan. Contoh ini berlaku sebagai pola semua tools, bukan patch khusus SVG.

### 0.4 Enforcement dan bukti

Sebelum mengubah UI: baca aturan ini, audit dashboard, shared CSS dan CSS setiap tool yang terdampak (termasuk inline styles, SVG UI, class Tailwind, border/ring/outline/shadow dan hardcoded colors). Reuse komponen/token yang sudah ada; jangan buat framework kedua. Untuk perubahan lintas tools, inventaris semua tool dari registry aktual, audit semua route dan state; jangan berhenti setelah satu halaman. Verifikasi computed styles pada kondisi normal (border dekoratif 0, tidak ada stroke palsu, fill sesuai token dashboard, tidak ada tema ungu), fokus keyboard, selected/disabled/error, dan visual mobile 360/390/412 serta desktop 1440. Jalankan build, typecheck, tes relevan dan screenshot aktual; laporkan semua route yang diuji dan yang belum. Pelanggaran memblokir rilis; jangan menyatakan seluruh tools patuh hanya berdasarkan satu screenshot. Jangan merge/deploy tanpa persetujuan.

## 1. Larangan mutlak
1. UI hanya memuat label, navigasi, data, konten asli, tombol dan pesan error. Jangan menulis penjelasan fitur, desain, cara kerja atau tujuan bagian.
2. Dilarang ikon AI-slop (bagian 4), emoji sebagai ikon, bullet atau dekorasi.
3. Jangan memilih Arial, Roboto, Inter, Helvetica atau system-ui sebagai font desain tanpa alasan kuat.
4. Dilarang lorem ipsum, placeholder generik atau "Judul di sini". Gunakan konten nyata.
5. Dilarang tampilan template: kartu identik di semua bagian, radius seragam, bayangan abu-abu seragam, gradient wash dekoratif.
6. Dilarang animasi dekoratif terus-menerus: blob, partikel, bounce, pulse.

## 2. Tanpa penjelasan di web
Dilarang subjudul penjelas ("Di sini kamu bisa melihat..."), blok Cara kerja/Kenapa memilih kami/Tentang desain ini, slogan kosong, catatan pembuat, rasional desain, komentar proses, bantuan panjang dan tooltip paragraf, label Contoh/Demo/Placeholder/Powered by AI.
Boleh label aksi ("Simpan perubahan"), form, navigasi, judul, data, angka, nama produk, pesan error satu baris yang menjelaskan masalah dan perbaikan, empty state satu baris yang mengajak bertindak, dan konten asli produk.
Gunakan sentence case, kata kerja aktif, istilah yang dipahami pengguna; satu elemen teks satu tugas. Hapus teks yang tidak dibutuhkan. Rasional desain hanya di chat/laporan, bukan UI. Jangan hilangkan informasi aksesibilitas atau status proses yang diperlukan.

## 3. Tipografi
- Pilih font menurut subjek, audiens dan tugas. Dashboard/data: terbaca kecil, angka tabular. Editorial: serif/sans berkarakter dan line-height longgar. Produk kreatif: bentuk khas. Monospace hanya kode/data teknis.
- Satu atau dua keluarga font dengan kontras jelas; skala tetap (misalnya 1.25/1.333), bobot, lebar dan jarak disengaja. Panjang baris di bawah 80 karakter; max-width 65ch untuk bacaan. Serif sedikit lebih longgar. Judul besar bagian desain. Fallback nyata dan font-display: swap.
- Dilarang aksen satu kata judul dengan italic/bold/warna lain, eyebrow ALL CAPS ber-letter-spacing, label kecil tak perlu, nomor 01/02/03 palsu, monospace demi gaya, panah pada setiap link/tombol, pola "KATA — potongan kalimat".

## 4. Ikon bebas AI-slop
- Dilarang sparkles, tongkat sihir, otak, robot, chip sebagai penanda AI; roket, petir, perisai-centang, gembok, bohlam, target, grafik naik sebagai ikon fitur; ikon dalam kotak berwarna di atas setiap judul kartu; deretan kartu fitur ikon+judul+deskripsi; emoji; campuran gaya solid/outline atau stroke berbeda.
- Ikon hanya jika membawa fungsi: aksi/status universal (tutup, cari, unduh, menu, navigasi). Satu keluarga dengan stroke, sudut, ukuran konsisten. Untuk ikon tool khusus, gambar SVG inline sesuai fungsi, bukan ikon wrench generik untuk semua tool. Utamakan teks/bentuk tipografis. Ikon aksi wajib label aksesibel.
- Grid launcher tool Lunar yang sudah diminta pengguna boleh dipertahankan; larangan grid kartu identik berlaku pada pola fitur dekoratif, bukan alasan merombak navigasi yang telah disetujui.

## 5. Tampilan tidak boring
Kenali subjek, bahan, istilah dan dunianya. Hero menampilkan hal khas (judul kuat, gambar, demo hidup atau interaksi), bukan otomatis angka besar/statistik/gradient. Satu elemen yang diingat, lainnya tenang. Hierarki melalui skala, ruang, kontras dan posisi. Variasikan ritme, kolom, perataan, kerapatan, sudut; asimetri jika tepat. Radius dan hierarki mengikuti dashboard publik. Warna wajib berasal dari token dashboard publik sesuai bagian 0; border dekoratif dilarang. Garis fungsional editor tetap diperbolehkan.
Dilarang default tanpa alasan brief: krem+serif kontras+terakota; hampir hitam+neon hijau/merah-jingga; gradient ungu-biru/mesh dekoratif; glass di semua permukaan; layout koran penuh garis tipis/radius nol/kolom padat; hitam tint #0B0B0B/#111 tanpa pertimbangan.
**Khusus Lunar:** ikuti identitas visual dashboard publik sesuai bagian 0; jangan menggunakan tema ungu pada tools atau menambahkan glass dekoratif. Jangan mengganti branding, layout utama, nama kartu, atau video header tanpa instruksi. VIP hanya akses tools, tidak dapat mengubah header. Jangan mengarang video, konten atau aset. Canvas tool berada di atas pengaturan jika sesuai brief Auto Trace; pertahankan fungsi preview, slider dan zoom.

## 6. Animasi
1. Motion noninteraktif hemat dan bertujuan; satu urutan masuk terorkestrasi lebih baik.
2. Dilarang fade-slide-up setiap section, hover naik+bayangan setiap kartu, parallax tanpa alasan, loop dekoratif.
3. Motion merespons buka/tutup/expand/konfirmasi/perubahan state dan menunjukkan perubahan.
4. Mikro 120–200 ms, transisi 200–350 ms, masuk utama maksimal 800 ms.
5. Pilih cubic-bezier sengaja; spring existing boleh dipertahankan jika sesuai brief dan durasi efektif.
6. Animasikan transform/opacity; jangan width, height, top, left. Interaksi canvas/slider yang memang mengubah geometri bukan animasi dekoratif; pertahankan fungsinya.
7. Hormati prefers-reduced-motion, matikan/sederhanakan gerak nonesensial.
8. Jangan menghalangi interaksi atau menunda konten penting.
9. will-change hanya selama diperlukan, lepas setelah selesai.

## 7. Lantai kualitas
Responsif hingga 360 px tanpa scroll horizontal; fokus keyboard terlihat; kontras WCAG AA; target sentuh minimal 44×44 px; HTML semantik (header, nav, main, button, label); alt bermakna atau kosong untuk dekorasi; prefers-color-scheme bila relevan (jangan paksa mode terang jika brief dark-only); tidak bertumpuk/terpotong. Uji keyboard, reduced motion, layar 360/390/412 dan desktop 1440. Jangan mengklaim hasil yang belum diuji.

## 8. Proses wajib
1. Rencana: audit token dashboard publik, peran font, konsep layout/wireframe dan komponen existing; jangan membuat palet baru.
2. Tinjau: bandingkan dengan template default; ubah bagian generik tanpa mengorbankan konsistensi Lunar.
3. Bangun: TypeScript strict, komponen semantik, CSS terisolasi sesuai struktur Agentools.md; perhatikan spesifisitas. Jangan membuat framework UI kedua tanpa alasan.
4. Kritik diri: cek checklist, hapus satu dekorasi yang tidak diperlukan. Jalankan build, tes browser dan cek visual. Laporkan keterbatasan di PR/chat, bukan UI.

## 9. Checklist akhir
- [ ] Tidak ada teks penjelasan, subjudul penjual, catatan desain.
- [ ] Tidak ada ikon AI-slop atau emoji.
- [ ] Font sesuai fungsi/subjek dan skala jelas.
- [ ] Tidak ada eyebrow ALL CAPS, aksen satu kata judul atau penomoran palsu.
- [ ] Satu elemen khas, lainnya tenang.
- [ ] Tidak ada grid kartu fitur dekoratif identik.
- [ ] Semua warna UI mengikuti dashboard publik; tidak ada tema ungu, border dekoratif atau outline button; semua kontrol utama filled dan fokus aksesibel.
- [ ] Animasi hemat, bertujuan, reduced motion.
- [ ] Responsif, fokus terlihat, kontras lolos.
- [ ] Konten nyata, bukan placeholder.
- [ ] Fungsi engine, akses dan kontrak tidak mengalami regresi.
Jawab ya hanya jika terbukti. Jika gagal, perbaiki atau laporkan blocker. Jangan merge/deploy tanpa persetujuan.
