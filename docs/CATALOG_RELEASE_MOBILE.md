# Registrasi katalog dari HP

## Melalui Lunar Control

1. Pada situs yang terhubung ke katalog tujuan, masuk ke **Lunar Control → Management Tools** sebagai owner. Pilih **Sinkronkan Tool** untuk melihat tool yang belum terdaftar.
2. Periksa ID, nama, dan kategori. Pilih **Daftarkan … tool nonaktif** untuk mengonfirmasi. Baris baru masuk dengan akses Member. Hasil per baris muncul di dialog, dan katalog admin dimuat ulang.
3. Jika muncul hasil **Gagal**, **Perlu dicek**, atau **Belum dicoba**, pilih **Muat ulang rencana**. Server membaca katalog terbaru sehingga percobaan berikutnya hanya menawarkan baris yang masih hilang.
4. Buka editor tool dan aktifkan setiap kartu yang sudah siap dan disetujui. Periksa kategori aktif dan izin provider jika diperlukan.

Lunar Control memakai sesi yang sudah ada dan mensyaratkan tepat satu `super_admin` aktif di Supabase. Preview rencana hanya membaca katalog. Konfirmasi berlaku lima menit untuk owner, proyek, dan rencana yang sama. Server mengambil ulang snapshot sebelum memproses daftar, dan setiap insert tercatat dengan aksi `tool.save` melalui RPC yang sudah ada. Dashboard Vercel Preview tidak menawarkan sinkronisasi produksi.

Jalur Lunar Control memakai persetujuan langsung dari sesi owner pada build yang sedang tayang. Bagian GitHub di bawah tetap tersedia bagi rilis yang memakai bukti CI dan persetujuan Ed25519.

## Melalui GitHub Actions

Gunakan GitHub lewat browser HP. Aktifkan tampilan desktop jika menu **Settings**, **Run workflow**, atau **Review deployments** tidak muncul. Workflow **Catalog release** dapat dijalankan setelah tersedia di branch default `main`.

## Jika deployment sukses tetapi kartu belum tampil

Vercel merilis implementasi, sedangkan Supabase menyimpan konfigurasi kartu. Workflow **Catalog release** hanya berjalan lewat **Run workflow**. Status deployment **READY** dan CI hijau bisa tercapai sebelum registrasi dijalankan. Lihat [riwayat Catalog release](https://github.com/akidwush/Lunar-tools/actions/workflows/catalog-release.yml) terlebih dahulu.

1. Buka `GET /api/catalog` pada domain produksi dari sesi guest dan cari ID yang dimaksud. Katalog menampilkan tool aktif dalam kategori aktif. `allowed: false` berarti kartu tampil, tetapi sesi itu belum boleh membuka tool.
2. Periksa `GET /api/tools/<id>` dan jalankan dry-run untuk ID yang ada di manifest. `TOOL_NOT_FOUND` (404) bersama ID dalam `registrations` mengonfirmasi baris belum terdaftar. Jika ID sudah ada dalam `existing` tetapi kartunya hilang, periksa status tool dan kategorinya di Lunar Control. `TOOL_ACCESS_DENIED` (403) sendiri juga bisa berarti peran sesi tidak memenuhi kebijakan.
3. Tinjau `registrations` sebelum memberi persetujuan apply. Daftar ini berisi calon baris yang akan dibuat sebagai Member dan nonaktif. `existing` berisi baris yang dipertahankan dengan konfigurasi owner saat ini. Bila ada `blockers`, selesaikan temuan tersebut sebelum apply.

Auto Trace (`auto-trace`) adalah contoh baris lama yang sudah aktif di kategori `tools` dengan akses VIP (`vvip`). Setelah registrasi, kelola setelan baris melalui Lunar Control. Contohnya, Motion 2D (`motion-2d`) direncanakan di kategori `tools` sebagai Member. Sinkronisasi mempertahankan konfigurasi tool lama.

## Siapkan environment sekali

Repositori ini publik. GitHub mendukung **Required reviewers** dan pembatasan branch untuk repositori publik, termasuk GitHub Free. Periksa ketersediaannya di **Settings → Environments**. Jika salah satu kontrol tidak tersedia, hentikan setup apply. Workflow menolak konfigurasi tanpa proteksi yang diperlukan. [Dokumentasi GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)

1. Di **Settings → Environments**, buat `catalog-plan-production` dan `catalog-apply-production`. Jika sudah memiliki proyek preview terpisah, buat juga `catalog-plan-preview` dan `catalog-apply-preview`.
2. Untuk setiap environment, pilih **Selected branches and tags** dan tambahkan satu aturan **Branch** untuk `main`. Gunakan branch `main` yang dilindungi terhadap perubahan workflow tanpa review.
3. Untuk setiap environment apply, aktifkan **Required reviewers**, pilih hanya `akidwush`, dan nonaktifkan bypass administrator. Jika owner yang sama menjalankan dan meninjau workflow, biarkan **Prevent self-review** tidak dicentang. Jika opsi itu diaktifkan, gunakan operator lain untuk dispatch agar owner dapat meninjau.
4. Tambahkan repository secret `CATALOG_ENV_READ_TOKEN`. Gunakan fine-grained PAT dengan akses hanya ke `akidwush/Lunar-tools` dan **Administration: Read** untuk membaca konfigurasi proteksi. Job apply memakai token bawaan GitHub dengan **Actions: Read** untuk memeriksa CI.

Tambahkan konfigurasi berikut **di masing-masing environment**.

| Jenis | Nama | Nilai |
| --- | --- | --- |
| Variable | `SUPABASE_URL` | Origin HTTPS Supabase untuk target environment ini |
| Variable, khusus preview | `LUNAR_PREVIEW_SUPABASE_URL` | Origin HTTPS proyek preview yang disetujui. Biarkan kosong untuk production |
| Variable | `LUNAR_PRODUCTION_SUPABASE_URL` | Origin HTTPS proyek produksi yang disetujui, wajib untuk kedua target |
| Secret | `SUPABASE_PUBLISHABLE_KEY` | Publishable key proyek target |
| Secret | `SUPABASE_SECRET_KEY` | Kredensial server proyek target |
| Variable, khusus apply | `LUNAR_OWNER_ID` | Identitas owner yang dipakai penanda tangan, misalnya `akidwush` |
| Secret, khusus apply | `LUNAR_OWNER_PUBLIC_KEY` | Kunci publik Ed25519 owner dalam format PEM |
| Secret, khusus apply | `CATALOG_APPROVAL_JSON` | Bukti persetujuan bertanda tangan untuk satu rencana, diisi setelah meninjau Summary |

Jika hanya ada satu proyek Supabase, gunakan target `production`. Isi `SUPABASE_URL` dan `LUNAR_PRODUCTION_SUPABASE_URL` dengan origin proyek produksi di kedua environment production. Environment dan URL preview boleh dibiarkan kosong. Target preview memerlukan proyek terpisah. CLI menolak URL preview yang kosong, sama dengan origin produksi, atau berbeda dari `SUPABASE_URL`. Untuk target preview, kedua binding wajib memakai origin proyek Supabase bawaan (`https://<project-ref>.supabase.co`) agar alias domain tidak dapat menyamarkan proyek produksi.

Dry-run memakai kontrak baca CLI yang ada dan membutuhkan kredensial server. Batasi kredensial tersebut ke environment dan branch tepercaya. Kunci **privat** Ed25519 tetap pada penanda tangan tepercaya milik owner. Jangan masukkan kunci privat ke GitHub, workflow input, atau situs penandatangan publik.

## Lihat rencana dan apply

1. Untuk melihat rencana saja, buka **Actions → Catalog release → Run workflow**, pilih `main` dan target, lalu biarkan **apply** tidak dicentang. Buka **Summary** untuk melihat commit, digest artefak, calon baris nonaktif, dan fingerprint.
2. Untuk registrasi, temukan run **Core checks** dan **Auto Trace browser checks** yang sukses pada SHA `main` yang akan dijalankan. Run ID adalah angka setelah `/actions/runs/`. Jalankan workflow dari `main`, centang **apply**, dan masukkan kedua run ID. Tahap dry-run akan membuat rencana baru dan tahap apply akan menunggu reviewer. Gunakan **Summary dari run ini** untuk persetujuan.
3. Tinjau target, commit, digest artefak, fingerprint, dan calon baris. Gunakan penanda tangan Ed25519 tepercaya yang dapat diakses dari HP untuk menandatangani byte UTF-8 JSON ringkas berikut. `expiresAt` adalah angka epoch milidetik dan paling lama 24 jam ke depan. Gunakan masa berlaku singkat.

   ```text
   ["lunar-owner-approval-v1","akidwush/Lunar-tools","<subject>","<commit>","<target>","<artifact>","<fingerprint>",<expiresAt>]
   ```

   Dari HP, simpan JSON berikut sebagai environment secret `CATALOG_APPROVAL_JSON` di environment apply yang sesuai. Isi `signature` dengan tanda tangan Ed25519 dalam base64.

   ```text
   {"repository":"akidwush/Lunar-tools","subject":"<subject>","commit":"<commit>","target":"<target>","artifact":"<artifact>","fingerprint":"<fingerprint>","expiresAt":<expiresAt>,"signature":"<base64>"}
   ```

4. Owner membuka run, memilih **Review deployments**, lalu menyetujui environment target. Approve di GitHub dan tanda tangan Ed25519 sama-sama diperlukan. Apply mengambil artefak dari dry-run pada run yang sama, memeriksa dua CI dan membaca ulang rencana. Jika rencana berubah atau persetujuan kedaluwarsa, jalankan ulang dan tanda tangani rencana baru.
5. Tinjau hasil di job apply dan hapus `CATALOG_APPROVAL_JSON` setelah selesai. Tool baru terdaftar sebagai Member dan nonaktif. Perubahan aktivasi tetap dikelola melalui Lunar Control. Workflow ini tidak mengaktifkan provider.

## Aktifkan kartu yang telah disetujui

1. Di **Lunar Control**, cari kartu yang baru terdaftar. Periksa kategori aktif, kebijakan akses, dan kesiapan tool. Untuk Motion 2D, gunakan kategori `tools` dan akses Member bila itu konfigurasi yang disetujui. Aktifkan lalu simpan hanya kartu yang sudah disetujui owner. Untuk tool online atau yang memerlukan provider, periksa konfigurasi dan izin provider sebelum aktivasi.
2. Muat ulang halaman Lunar dan cek `GET /api/catalog`. ID yang diaktifkan harus terlihat sebagai guest maupun Member. Untuk kartu Member, guest akan melihat `allowed: false`, sedangkan Member aktif akan dapat membuka kartu.
3. Uji dari kartu memakai akun yang berhak. Untuk Motion 2D, buka dari katalog dan gunakan ZIP PNG sintetis untuk memeriksa preview dan ekspor lokal. Jika perlu menyembunyikan kartu kembali, nonaktifkan kartu itu melalui Lunar Control.

Jika owner belum memiliki penanda tangan Ed25519 tepercaya yang dapat diakses dari HP, gunakan dry-run saja sampai penanda tangan siap. [Panduan review GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments)
