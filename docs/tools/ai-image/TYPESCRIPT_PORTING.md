# Pemetaan port TypeScript

| Sumber | Tujuan | Perilaku |
| --- | --- | --- |
| `loadPuterSdk`, runtime JS | `runtime/puter-sdk.ts`, `puter-types.ts` | Loader bersama, URL resmi, timeout 15 detik, validasi kemampuan dan retry setelah gagal |
| `refreshAccount`, `connectPuter` | `runtime/puter-auth.ts`, `usePuterAccount.ts` | Identitas, login eksplisit, pergantian akun dan allowance |
| `MODEL_CATALOG`, `discoverModels`, `chooseDefault` | `core/model-catalog.ts`, `model-discovery.ts` | Sepuluh ID, alias, prioritas, filter kemampuan dan cache 5 menit |
| `STYLE_PRESETS`, `IDEA_PRESETS`, `generationOptions` | `core/prompt-presets.ts`, `generation-options.ts` | Prompt dan rasio, opsi kualitas per model, batas jumlah referensi |
| `prepareReferenceBlob`, `sourceInputs` | `core/image-files.ts` | Validasi piksel, urutan, Blob atau data URI, WebP 0,95 untuk format tertentu |
| `generateImage`, `canFallback` | `core/generation-engine.ts`, `provider-errors.ts` | Pemeriksaan akses, anti-duplikasi, pemulihan satu kali hanya untuk rute yang ditolak secara jelas |
| `materializeGeneratedImage`, `removePuterOutput` | `core/result-image.ts`, `output-cleanup.ts` | Blob lokal terverifikasi, unduh, hapus file sementara milik permintaan |
| `renderPuterImage`, CSS donor | `ToolPage.tsx`, `styles.css` | Empat mode, kontrol model, pratinjau, unduh dan pakai ulang hasil |
| Manifest, konfigurasi shell dan migration 027 | Manifest dan registry Lunar | `browser-online`, rute Member, baris awal nonaktif lewat sinkronisasi |

Boundary menerima respons sebagai `unknown` dan memeriksa bentuknya. Request engine, status koneksi, operasi UI dan parameter model memiliki tipe. SDK resmi menerima `input_images` untuk satu maupun banyak gambar. Field legacy tidak dikirim bersama array karena dapat membuat SDK mengunggah Blob yang sama dua kali. Fallback mempertahankan rasio, tipe dan nilai opsi kualitas serta jumlah referensi. Penggantian model ditampilkan bersama hasil.
