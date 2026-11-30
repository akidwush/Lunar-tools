# Agentools.md — Lunar Tools

## 1. Mandat Codex
Bertindak sebagai Senior TypeScript Engineer, Software Architect dan QA Engineer. Baca AGENTS.md, dokumen ini, package.json, tsconfig, CI, struktur repo dan implementasi tool terkait. Gunakan main terbaru. Jangan menganggap rancangan target sudah tersedia.

## 2. Aturan wajib
- Source aplikasi dan tes wajib .ts/.tsx, TypeScript strict. CSS, SQL, JSON/YAML dan aset tetap sesuai format.
- Dilarang any, @ts-nocheck, @ts-ignore atau assertion tanpa pembuktian untuk menyembunyikan error. Validasi data eksternal dari unknown; gunakan discriminated union.
- JS hasil kompilasi hanya di direktori build yang diabaikan Git. Jangan commit node_modules, dist, build-server, secret atau file sementara.
- Jangan menulis ulang engine hanya untuk merapikan struktur. Pertahankan algoritma, parameter, presisi, timeout, output, cancel dan kemampuan asli. Jangan klaim kesetaraan performa tanpa tes.

## 3. Struktur folder target
```text
src/tools/
  registry.ts             # jika sudah tersedia
  shared/                 # helper yang benar-benar dipakai bersama
  <tool-id>/
    index.ts
    ToolPage.tsx
    components/
    hooks/
    core/
    api.ts                # jika online
    types.ts
    styles.css
    tests/
server/tools/
  registry.ts             # jika sudah tersedia
  <tool-id>/
    engine.ts
    route.ts
    types.ts
    engine.test.ts
    route.test.ts
tests/                    # browser/E2E lintas komponen
database/                 # migrasi SQL berurutan
docs/tools/<tool-id>.md
```
Pertahankan src/public, src/admin, src/auth, server/index.ts, auth-core.ts, policy.ts, catalog.ts dan rate-limit.ts sebagai infrastruktur terpusat. Buat hanya folder yang diperlukan. Tool offline murni tidak perlu backend. Registry adalah target, bukan asumsi. Jangan memindahkan tool lama massal tanpa persetujuan.

## 4. Penamaan dan tanggung jawab
- ID kebab-case stabil dan unik; folder frontend/backend, katalog dan dokumentasi konsisten. Jangan ubah nama kartu atau ID existing tanpa instruksi.
- Komponen PascalCase, fungsi camelCase, konstanta UPPER_SNAKE_CASE.
- ToolPage menangani input, progress, error, preview dan export; jangan menanam algoritma berat di render.
- core berisi pemrosesan browser; pisahkan DOM, state dan I/O jika memungkinkan tanpa mengubah perilaku.
- engine.ts independen dari React, DOM dan admin. route.ts memvalidasi input, memanggil engine, meneruskan AbortSignal dan memetakan error aman.
- Jangan impor server ke browser atau expose secret/provider internal. Shared hanya untuk kontrak yang jelas dan digunakan lintas tool. Hindari circular dependency.

## 5. Integrasi
1. Audit sumber dan lisensi; catat repo, commit, file, algoritma, parameter, dependensi, batas input/output.
2. Tentukan offline, online atau hybrid. Jangan menambah server untuk tool offline tanpa alasan.
3. Buat folder ID tool, kontrak input/output dan engine dahulu.
4. UI konsisten dengan Lunar; lazy loading melalui import yang dapat dianalisis bundler jika registry mendukung.
5. Daftarkan pada routing/registry aktual. Jika belum ada gunakan pola existing atau usulkan refactor terpisah, bukan router kedua.
6. Tool online: API same-origin, validasi server, policy, rate limit, batas payload, timeout dan cancel.
7. Daftarkan tool melalui dashboard admin. Dilarang membuat SQL khusus untuk kartu tool; migrasi hanya untuk perubahan schema yang disetujui.
8. Tambahkan unit, integration dan browser test sesuai risiko serta dokumentasi.

## 6. Hak akses
Guest: publik. Member: publik dan login. VIP: semua tools aktif termasuk premium, tunduk maintenance, suspension dan batas keamanan. VIP bukan admin, tidak boleh mengganti video header, tema atau konfigurasi website. Pertahankan identifier internal vvip jika dipakai kontrak API/database; label publik VIP. Pemeriksaan akses server wajib setiap eksekusi. UI bukan batas keamanan; tool offline yang dikirim ke browser tidak boleh diklaim terlindungi dari modifikasi client.

## 7. Performa dan keamanan
- Jangan turunkan kualitas, resolusi atau presisi tanpa persetujuan.
- Web Worker untuk pekerjaan berat jika pengukuran mendukung. Hindari blok main thread, base64/salinan buffer yang tidak perlu; pertahankan transport sumber bila kompatibilitas membutuhkannya.
- Bersihkan object URL, listener, worker, timer dan request saat unmount/input berubah.
- Batasi memori, dimensi, upload, konkurensi; validasi isi file jika relevan.
- Sanitasi SVG/HTML tidak tepercaya; cegah SSRF melalui URL provider. Jangan log gambar atau token; jangan fallback engine diam-diam.
- Auto Trace: pertahankan parameter, preprocessing, sanitasi, ungroup dan zoom 1000×. Buktikan perubahan dengan fixture dan benchmark.

## 8. Gerbang penerimaan
Gunakan perintah aktual repo; jangan hapus tes untuk meloloskan CI.
```sh
npx tsc -p tsconfig.tools-server.json
npx tsc -p tsconfig.server-build.json
npm run build
node --experimental-strip-types --test server/*.test.ts
node --experimental-strip-types --test server/tools/auto-trace/*.test.ts
node --experimental-strip-types --test src/tools/svg-viewport.test.ts
docker compose config --quiet
```
Tambahkan tes tool baru ke CI. Jalankan browser CI untuk UI/canvas. Uji input valid/invalid, batas ukuran, guest/member/VIP, maintenance, timeout, cancel, kegagalan provider dan output. Bandingkan fixture sumber, latensi dan memori pada lingkungan sama. Bedakan mock dan provider nyata. Pastikan Docker production membangun dan menjalankan backend hasil kompilasi.

## 9. Dokumentasi
docs/tools/<tool-id>.md memuat ID/nama, kategori, mode, sumber/lisensi, struktur, alur data, API, akses, parameter, batas input, error, dependensi, pengujian, benchmark dan keterbatasan. Tanpa secret.

## 10. Git dan laporan
Branch terpisah, commit terfokus, PR. Jangan merge main, deploy atau migrasi live tanpa persetujuan. Jangan ubah UI global, auth atau engine lain di luar kebutuhan. Saat memindahkan file, perbarui import, tes, build dan docs; hapus file lama setelah verifikasi. Nol source JS/MJS/CJS/JSX baru. Laporkan file, kontrak, CI beserta link, benchmark, risiko dan hal belum terverifikasi. Jangan klaim selesai jika gerbang gagal.

## 11. Penggunaan
Baca dan ikuti Agentools.md sebelum mengerjakan tool apa pun. AGENTS.md root wajib merujuk dokumen ini; nama khusus Agentools.md tidak diasumsikan otomatis dibaca Codex.

## Katalog tunggal
Manifest `server/tools/manifest.ts` menentukan ID implementasi; registry server dan frontend harus lengkap terhadap ToolId. Admin memilih implementasi yang belum terdaftar. Database menyimpan konfigurasi katalog saja. Tidak ada seed SQL per tool. Jangan mengaktifkan ID tanpa implementasi.
