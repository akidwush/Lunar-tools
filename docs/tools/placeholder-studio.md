# Placeholder Studio

ID `placeholder-studio`, kategori `tools`, mode `browser-online`, kontrak Lunar v1. Mode Classic tetap offline dan memakai entri katalog yang sama.

## Sumber

Kedua donor memakai blob `251c88cb97f9c9ce2e107ae183545c5b5dc690b1` untuk Placeholder Studio V4. Lunar mempertahankan alur prompt Nexora dengan kontrak Placeholdr yang berlaku untuk gambar baru. Implementasi TypeScript tidak membawa aset, CSS, atau SDK donor.

- [Asu, commit d7ebeee](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/js/features/placeholder-studio.js)
- [Nexora, commit db0caaa](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/features/placeholder-studio.js)
- [Placeholdr API](https://placeholdr.dev/llms-full.txt) · [Ketentuan](https://placeholdr.dev/terms) · [Privasi](https://placeholdr.dev/privacy)

| Bagian | Perilaku Lunar |
| --- | --- |
| Classic | Renderer lokal 10–4000 px per sisi. SVG atau PNG/JPEG/WebP 1–3× hingga 32 MP, pengaturan font, penataan teks, latar, dan transparansi. |
| Prompt AI | 64–2048 px per sisi, maksimum 120 code point Unicode setelah normalisasi, gaya `photographic`, `digital-art`, `anime`, dan seed 1–3. Label karakter mengikuti Unicode NFC, huruf kecil, dan spasi yang dirapikan. Preview memakai dimensi aktual raster. Unduhan memakai blob yang sudah diterima. |
| Donor lama | Donor memiliki batas 1.000 kata, enam gaya, dan polling SVG dengan jeda mulai 1,5 detik. Gaya legacy tetap berlaku untuk URL lama di provider. Mode Prompt AI Lunar membuat URL baru sesuai API terkini. |

## Kontrak Placeholdr

Browser mengirim `GET https://placeholdr.dev/{lebar}x{tinggi}/{prompt-terenkode}?style={gaya}&seed={seed}` setelah pengguna menekan Buat gambar AI dan akses Lunar diperiksa ulang. Request membawa origin Lunar sebagai referrer agar Placeholdr menerapkan kuota domain. Request tidak membawa cookie, API key, atau autentikasi Placeholdr. Redirect ditolak.

- `200` dengan JPEG, PNG, atau WebP diterima setelah validasi byte, dimensi, MIME, dan decode Lunar. Provider mengizinkan cache publik untuk gambar yang tersimpan. URL sumber dan salinan HTML/Markdown/CSS tersedia setelah hasil diterima.
- `202` berarti belum selesai. Body dilepas tanpa dirender. Lunar mengulang URL yang sama setelah minimal lima detik atau nilai `Retry-After` jika lebih lama. Batas tunggu satu job 60 detik dan request 12 detik.
- `429` dan `503` mengakhiri polling. Pengguna dapat mencoba lagi setelah `Retry-After`. Jika header kuota menandakan batas harian, tampilan menghormati reset pukul 00.00 UTC. Waktu tunggu disimpan di sesi tab tanpa menyimpan prompt.
- Batalkan atau pindah mode menghentikan penantian di browser. Placeholdr dapat meneruskan job yang sudah diterima. Tidak ada proxy otomatis atau pergantian seed untuk melewati batas.
- Respons raster dibatasi 16 MiB. SVG status, respons selain 200, dan format lain tidak diperlakukan sebagai hasil gambar.

Placeholdr menyimpan prompt dan gambar dalam URL publik. Pesan di dekat input menyebut penyimpanan ini dan meminta pengguna menghindari data pribadi atau rahasia. Lunar tidak menyimpan riwayat prompt. Akses Member Lunar tidak menjadikan URL gambar bersifat privat.

## Mengaktifkan Prompt AI

`GET /api/tools/placeholder-studio` mengembalikan `promptAvailable` setelah pemeriksaan tool, kategori, dan maintenance. Flag server `PLACEHOLDER_PROMPT_PROVIDER_AUTHORIZED` default mati. Placeholdr mendokumentasikan pemakaian gratis untuk pengembangan dan situs kecil. Batas saat ini 30 generasi baru per hari per IP dan per domain, hingga 30 per menit, serta kapasitas antrean bersama. Hasil yang sudah tersimpan tidak memakai jatah generasi lain. Ketentuan dan batas provider dapat berubah.

1. Untuk Preview Vercel, pemilik proyek dapat menambah `PLACEHOLDER_PROMPT_PROVIDER_AUTHORIZED=true` di **Settings → Environment Variables** untuk **Preview** dengan scope branch `feat/placeholder-ai-prompt`. Buat deployment Preview baru setelah perubahan variabel supaya nilainya terbaca.
2. Dengan sesi yang memang berhak mengakses Placeholder Studio, buka katalog dan pilih **Prompt AI**. Endpoint tool perlu mengembalikan `promptAvailable: true`. Uji satu prompt sintetis dan pertahankan Classic jika provider sedang membatasi generasi.
3. Untuk Production, gunakan variabel server yang sama di scope **Production** hanya setelah persetujuan pemilik dan verifikasi Preview, lalu deploy konfigurasi yang disetujui. Untuk VPS, set pada environment proses API dan restart API mengikuti prosedur rilis yang sama.

Tidak perlu Pro, token, atau kredensial tambahan untuk kontrak gratis. PR ini tidak mengubah environment Vercel, status katalog, entitlements, atau database.

## Pengujian

`prompt-api.ts` menjaga validasi dan respons provider. `PromptPanel.tsx` menjaga status, cooldown, preview, berbagi, unduhan, dan cleanup. `ToolPage.tsx` mempertahankan pengaturan Classic saat berganti mode. `server/handler.ts` hanya memberikan info ketersediaan setelah izin akses.

Unit test menguji validasi Unicode, HTTP 202 dengan `Retry-After`, penolakan format, pembatalan, serta cooldown 429/503. Browser CI memakai fixture 360/390/412/1440 px untuk katalog → prompt → preview → unduh, atribusi origin, pesan publik, dan penolakan akses. Tes HTTP memeriksa bahwa flag default mati, Classic tetap tersedia untuk akun yang berhak, dan guest tidak mendapat kemampuan Prompt AI. Bukti provider live dilaporkan terpisah dari fixture dan tidak mewakili latensi produksi.

### Pemeriksaan provider live

Pada 31 Desember 2026, [satu runner Core CI](https://github.com/akidwush/Lunar-tools/actions/runs/52968417145/job/163998140151) menguji API gratis dengan origin localhost dan tanpa token.

- Contoh resmi yang sudah tersimpan memberi HEAD `200 image/jpeg`, `Access-Control-Allow-Origin: *` dan header CORS yang mengekspos `Retry-After` serta `X-Placeholder-Limit`.
- Contoh sintetis awalnya memberi HEAD `404`. Satu GET mengembalikan `202 image/svg+xml` dan `Retry-After: 5`. Dua HEAD pada URL yang sama, dengan jeda yang sesuai, mengembalikan `404` lalu `200 image/jpeg`.
- Pemeriksaan tersebut membuktikan kontrak provider gratis dan kesiapan gambar pada runner. Atribusi referrer origin Lunar diuji dengan fixture Chromium. Kuota domain produksi dan browser produksi dengan provider live belum diperiksa.

Pemeriksaan live tersebut bersifat satu kali. Suite CI reguler hanya memakai fixture dan tidak mengirim prompt ke provider.
