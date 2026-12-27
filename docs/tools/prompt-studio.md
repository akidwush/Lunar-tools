# Prompt Studio

`prompt-studio` · Tools · offline · kontrak v1 · default Member, nonaktif

Isi subjek dan blueprint visual untuk menyusun prompt gambar atau video.
Compiler gambar mencakup Universal, Midjourney, FLUX, Stable Diffusion, dan
Ideogram. Profil video menyusun instruksi gerak, kamera, lingkungan,
kontinuitas, serta hingga empat baris timeline. Prompt dan parameter bisa
diunduh sebagai JSON atau disalin dari pratinjau.

Port TypeScript dari
[compiler Asu d7ebeee](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/lib/prompt-studio-core.js#L246).
Tata letak prompt, instruksi teks persis, profil, prompt negatif, dan rencana
gerak mengikuti jalur compiler asli. Subjek dibatasi 4.000 karakter, teks
persis 500, dan masukan per bidang 800. Browser memproses dan mengekspor hasil
secara sinkron. Tidak ada SDK, aset sumber tambahan, atau koneksi provider.

Alur Gemini yang membaca gambar, menghasilkan blueprint, menyarankan
varian, dan merevisi prompt masih membutuhkan konfigurasi provider.
Pengguna mengisi blueprint secara langsung pada port ini.
