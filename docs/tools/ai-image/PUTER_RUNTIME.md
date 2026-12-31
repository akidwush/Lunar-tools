# Runtime Puter dan kontrak provider

SDK resmi dimuat dari `https://js.puter.com/v2/` setelah workspace melewati pemeriksaan akses Lunar. Loader tunggal mendeteksi `ai.txt2img`, `auth.isSignedIn`, `signIn` dan `getUser` sebelum menyerahkan runtime. Kapabilitas opsional diperiksa saat dipakai. Audit CDN memakai SDK bertanggal 2026-12-29 dengan SHA-256 `a8c3dd82deb624d98e5ce8d43bf5781ea588a48adabf15e823443299e6031e38`. Kanal v2 resmi dapat berubah.

Pemilihan akun terjadi karena klik. `getMonthlyUsage` bersifat opsional. Discovery memanggil `drivers.call('puter-image-generation', 'models', {})` pada akun Puter yang terhubung. Cache lima menit diikat ke identitas akun. Discovery yang kosong dan discovery yang gagal punya hasil berbeda. Katalog cadangan tidak membuktikan ketersediaan live.

| Model | Opsi kualitas |
| --- | --- |
| GPT Image, Gemini, Grok, Seedream | `quality` sesuai model |
| FLUX.2 Klein | `output_megapixels` |
| Leonardo Lucid Origin | `generation_mode`, hanya mode Buat |
| Qwen Image | `providerOptions.imageSize`, paling banyak satu referensi |

`ratio: { w, h }` memakai aspek target. Jika FS tersedia, setiap percobaan memiliki `puter_output_path` acak. Engine membaca hasil, atau memakai sumber SDK lewat fetch native dan `puter.net.fetch` untuk kegagalan transport HTTPS. Cleanup mencoba menghapus path yang dibuat engine pada akun yang sama. Kegagalan cleanup menghasilkan peringatan.

Kode model tidak ditemukan atau rute tidak didukung dapat membuat satu percobaan pengganti. Auth, kuota, moderasi, jaringan, dan 5xx tidak memicu pengulangan otomatis. SDK tidak menawarkan cancel inference pada kontrak ini. Meninggalkan halaman menghentikan pembaruan UI lokal dan cleanup masih dicoba ketika hasil tersedia.

[SDK](https://docs.puter.com/frameworks/) · [txt2img dan test mode](https://docs.puter.com/AI/txt2img/) · [Auth](https://docs.puter.com/Auth/) · [Usage](https://docs.puter.com/Auth/getMonthlyUsage/) · [User-pays](https://docs.puter.com/user-pays-model/)
