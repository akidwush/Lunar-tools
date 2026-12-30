# AGEN UI & ANIMASI — LUNAR TOOLS

Seluruh agent wajib membaca dan mematuhi [ANTI_GIMMICK.md](./ANTI_GIMMICK.md) sebelum mengubah Lunar Tools.
Berlaku untuk setiap UI Lunar Tools: web, aplikasi, dashboard admin, landing page, halaman tool dan komponen. Wajib, kecuali pengguna secara eksplisit meminta sebaliknya. Instruksi tertulis pengguna menang jika konflik. Baca Agentools.md untuk arsitektur engine. Jangan mengubah algoritma, hak akses, API atau database hanya demi desain.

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
Kenali subjek, bahan, istilah dan dunianya. Hero menampilkan hal khas (judul kuat, gambar, demo hidup atau interaksi), bukan otomatis angka besar/statistik/gradient. Satu elemen yang diingat, lainnya tenang. Hierarki melalui skala, ruang, kontras dan posisi. Variasikan ritme, kolom, perataan, kerapatan, sudut; asimetri jika tepat. Radius/bayangan/border mengikuti hierarki. Palet 4–6 warna bernama dengan hex dalam CSS variables. Garis, border, nomor dan pembagi harus informatif.
Dilarang default tanpa alasan brief: krem+serif kontras+terakota; hampir hitam+neon hijau/merah-jingga; gradient ungu-biru/mesh dekoratif; glass di semua permukaan; layout koran penuh garis tipis/radius nol/kolom padat; hitam tint #0B0B0B/#111 tanpa pertimbangan.
**Khusus Lunar:** pertahankan arah dark-purple, glass iPhone yang telah disetujui, gunakan glass selektif untuk hierarki/interaksi. Jangan mengganti branding, layout utama, nama kartu, atau video header tanpa instruksi. VIP hanya akses tools, tidak dapat mengubah header. Jangan mengarang video, konten atau aset. Canvas tool berada di atas pengaturan jika sesuai brief Auto Trace; pertahankan fungsi preview, slider dan zoom.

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
1. Rencana: palet 4–6 hex bernama, peran font, konsep layout/wireframe dan satu elemen khas. Audit token/komponen existing sebelum membuat baru.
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
- [ ] Palet tidak generik; pengecualian identitas Lunar yang disetujui.
- [ ] Animasi hemat, bertujuan, reduced motion.
- [ ] Responsif, fokus terlihat, kontras lolos.
- [ ] Konten nyata, bukan placeholder.
- [ ] Fungsi engine, akses dan kontrak tidak mengalami regresi.
Jawab ya hanya jika terbukti. Jika gagal, perbaiki atau laporkan blocker. Jangan merge/deploy tanpa persetujuan.
