# Placeholder Studio

ID `placeholder-studio`, kategori `tools`, mode `browser-online`, kontrak v1. Mode Classic tetap offline. Katalog dan kebijakan akses menggunakan entri yang sama, dengan default registrasi Member nonaktif.

## Sumber dan perilaku

Kedua donor memakai blob `251c88cb97f9c9ce2e107ae183545c5b5dc690b1` untuk Placeholder Studio V4. Audit membaca implementasi, adapter HTTP, dan tes donor. Lunar mengimplementasikan ulang kontrak di TypeScript tanpa menyalin aset, CSS, atau SDK donor.

- [Asu, commit d7ebeee](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/assets/js/features/placeholder-studio.js)
- [Nexora, commit db0caaa](https://github.com/akidwush/dika-nexora-ganteng/blob/db0caaa9def87f8b159b0b4ff7fffecc8ff30584/assets/js/features/placeholder-studio.js)
- [Tes kontrak Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/scripts/test-placeholder-studio.js)

| Mode | Input dan hasil |
| --- | --- |
| Classic | Renderer lokal 10–4000 px per sisi, awal 1280 × 720. SVG atau PNG/JPEG/WebP 1–3× hingga 32 MP. Delapan baris teks, font perangkat, warna, perataan, dan transparansi. JPEG tidak mendukung transparansi. |
| Prompt AI | Awal 1024 × 768, 128–2048 px per sisi, enam gaya donor, seed 1–3 dan maksimal 1.000 kata. Preview memakai dimensi aktual hasil. Unduh raster, salin URL/HTML/Markdown/CSS, atau buka sumber setelah ada hasil. |

## Provider dan aktivasi

Kontrak donor adalah `GET https://placeholdr.dev/{lebar}x{tinggi}/{prompt-terenkode}?style={gaya}&seed={seed}`. Tidak ada token, cookie provider, proxy, atau provider pengganti. Browser hanya mengirim prompt setelah pengguna menekan Buat gambar AI dan akses Lunar diperiksa ulang. Prompt tercantum pada URL hasil. Form menjaga draf di memori dan tidak menyimpan riwayat prompt.

`GET /api/tools/placeholder-studio` mengembalikan `promptAvailable` setelah pemeriksaan akses, kategori, dan maintenance yang sama. Flag server `PLACEHOLDER_PROMPT_PROVIDER_AUTHORIZED` default mati. Owner dapat mengaktifkannya setelah hak penggunaan, ketentuan CORS, kuota dan kemungkinan biaya Placeholdr jelas. Tidak ada perubahan konfigurasi produksi dalam PR ini. Endpoint publik dan penggunaan oleh donor bukan bukti izin penggunaan untuk Lunar.

Job berulang pada URL yang sama hanya ketika menerima SVG status dari provider. Jeda mengikuti donor 1,5 / 2 / 3 / 4 / 5 detik dengan batas 60 detik per job dan 12 detik per request. Request gagal, ditolak, redirect, dan kuota 429 menghentikan job. Pembatalan dan perpindahan mode menghentikan polling browser. Provider mungkin tetap memproses request yang sudah diterima.

URL dibatasi 8.192 karakter, SVG status 64 KiB, dan raster 16 MiB. SVG provider dibaca sebagai teks untuk mengenali status dan tidak dirender. Hasil akhir harus raster yang lolos validasi byte, dimensi, MIME dan decode Lunar. SVG hasil akhir donor, fallback membuka sumber saat CORS gagal, dan riwayat konfigurasi donor berada di luar port ini. File raster diunduh dari blob hasil yang sudah diterima, sehingga unduh tidak mengulang request generasi.

## Implementasi dan verifikasi

- `ToolPage.tsx` menjaga pengaturan Classic dan draf prompt saat berganti mode. `PromptPanel.tsx` menangani pemeriksaan akses, status, preview, unduh, berbagi, dan cleanup.
- `prompt-api.ts` menangani validasi, URL Placeholdr, batas respons, backoff dan pembatalan. Validasi raster memakai pemeriksa hasil gambar Lunar yang sudah ada.
- `server/handler.ts` menambahkan informasi ketersediaan pada akses tool yang sudah ada. Tidak ada endpoint pemrosesan server baru, dependency baru, migrasi, atau SQL.
- Unit dan integrasi ada di `src/tools/local-engines.test.ts` dan `server/index.integration.test.ts`. Browser CI memakai fixture PNG dan SVG status pada 360/390/412/1440 px. Skenario memeriksa katalog → Prompt AI → preview → unduh, dimensi file, pembatalan, akses kedaluwarsa, dan peralihan kembali ke Classic.
- Provider live, kualitas AI, latensi produksi, dan perangkat fisik belum terverifikasi. Fixture menguji perilaku transport dan aplikasi, tanpa meminta inferensi kepada Placeholdr.
