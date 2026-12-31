# Audit sumber Lunar AI Image

Sumber adalah `akidwush/dika-nexora-ganteng` pada `db0caaa9def87f8b159b0b4ff7fffecc8ff30584`. Pemeriksaan checkout memakai objek Git pada SHA tersebut. [Sumber](https://github.com/akidwush/dika-nexora-ganteng/tree/db0caaa9def87f8b159b0b4ff7fffecc8ff30584)

| Bagian | Berkas sumber yang ditinjau |
| --- | --- |
| Engine dan UI | `assets/js/features/puter-image.js`, `assets/js/features/puter-runtime.js`, `assets/css/features/puter-image.css` |
| Pemanggilan tool | `assets/module-manifest.json`, `assets/config.js`, `assets/js/core/app.js`, `assets/js/core/shell.js`, `assets/js/core/lazy-loader.js`, `assets/js/core/tool-registry.js` |
| Deployment dan katalog | `README.md`, `vercel.json`, `database/migrations/027_puter_ai_image.sql` |
| Regresi | `scripts/test-puter-image-studio.js`, `test-puter-image-hf25.js`, `test-puter-image-runtime-hf26.js`, `test-puter-image-upgrade-2026.js`, `test-puter-models-hf27.js`, `test-puter-provider-recovery-hf28.js` |

Renderer donor membuat workspace langsung pada DOM, dan masing-masing runtime berpotensi memuat SDK sendiri. Port menggabungkan loader dan memakai React dengan akses Lunar. Akses `NexoraAccount.ensureAccess` berpindah ke `checkTool`, sedangkan clipboard memakai API browser. Perilaku pemulihan sumber mengulangi beberapa kegagalan provider yang ambigu. Port mempersempit pengulangan untuk menghindari tagihan ganda.

Migration donor memakai skema lain. Lunar memakai manifest dan registrasi universal. AI Video, AI Image Hair, AI Image Experimental, ONNX, Android wrapper dan relay token tetap di proyek sumber. Donor tidak dimodifikasi.
