# Kalkulator Win Rate

`winrate-calculator` · tools · offline · kontrak v1

Satu halaman Lunar menggabungkan kalkulator lokal kedua koleksi game
Nexora. Mode jumlah kemenangan mengikuti masukan FF Tools dan mode
persentase mengikuti masukan ML Tools. Keduanya menghitung kemenangan
beruntun minimum, persentase saat ini, dan persentase setelah rentetan
kemenangan. Jumlah pertandingan 1–10.000.000. Persentase menerima hingga
dua desimal. Masukan persentase dianggap sebagai estimasi jika angka
yang ditampilkan game sudah dibulatkan.

Perhitungan TypeScript memakai satu formula dengan pembulatan berbasis
integer agar batas kemenangan tetap tepat. Nilai target 100% hanya
tercapai bila seluruh pertandingan sebelumnya sudah dimenangkan.
Input dan hasil tetap di browser. Halaman dibuka melalui registry Lunar
dengan default Member dan nonaktif.

- [Sumber koleksi utama](https://github.com/akidwush/dika-nexora-ganteng/tree/db0caaa/assets/apps).
- [Sumber koleksi kedua](https://github.com/akidwush/Asu-memek-work-bangsat/tree/b520c55/assets/apps).

Tool hanya menggunakan rumus matematika yang ditunjukkan kedua sumber.
Engine lookup, pencarian script, sumber akun, dan provider game berada
di luar port. Tes Node membandingkan dua bentuk masukan, batas pembulatan,
dan kasus yang mustahil. Tes Chromium memeriksa hasil pada rute katalog.
