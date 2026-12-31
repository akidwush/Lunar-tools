# Workspace dan aksesibilitas

Workspace mendahulukan akun, mode, dan hasil. Form berada setelah hasil di layar sempit dan berdampingan pada ruang yang cukup. Gambar tetap `contain` agar potret dan lanskap utuh. Dialog foto memakai fokus browser dan menerima Escape. Nama kontrol dan status proses tersedia untuk teknologi bantu.

Kontrol memakai surface dan primary netral dari `src/public/launcher.css`, termasuk `--launch-circle`, `--launch-bg`, dan `--launch-text`. Fokus memakai garis kontras yang terlihat saat navigasi keyboard. Kontrol filled, satu unduhan, dan satu aksi Buat lagi untuk input yang sama. Preferensi reduced motion mematikan mikrotransisi. Status proses mengikuti fase aktual.

Tes Chromium mengambil gambar aplikasi dengan fixture SDK pada viewport 390 dan 1440 px. Rangkaian yang sama memeriksa overflow pada 360, 390, 412, 768 dan 1440 px. Lihat artefak workflow browser pada PR untuk melihat bukti yang dihasilkan.
