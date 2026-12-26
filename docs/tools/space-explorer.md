# Space Explorer

`space-explorer` · tools · online · kontrak v1

Port arsip misi Mars dari [Asu-memek-work-bangsat d7ebeee](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeee/lib/space-explorer.js).
Empat pencarian sumber dipertahankan: Perseverance, Curiosity, Ingenuity dan
Mars Reconnaissance Orbiter. Halaman menampilkan judul, kredit, tanggal,
keterangan dan tautan detail. Thumbnail mengarah ke host resmi NASA dan
tidak dibundel ke dalam Lunar. Cakupan awal hanya arsip Mars.

`POST /api/tools/space-explorer/execute` menerima `section: "mars"`, misi
yang dipilih, dan halaman 1–10. Lunar memeriksa sesi dan akses katalog
sebelum server meminta halaman dari NASA Image and Video Library. Permintaan
dibatasi 1 KiB, 30 per menit per alamat, dan 8 panggilan upstream serentak per
instance. Permintaan NASA berdurasi maksimal 10 detik dan respons JSON
dibatasi 2,5 MB. Pengguna tidak bisa menetapkan URL provider. Backend
menyaring URL thumbnail, thumbnail sumber dimuat browser dari NASA, dan
permintaan NASA tidak membawa kredensial Lunar. Tidak perlu API key.
Cache proses memuat maksimal 40 kombinasi misi/halaman, segar 15 menit,
dengan label data tersimpan untuk fallback usia maksimal 24 jam.
Registrasi awal nonaktif untuk Member.

Unit memverifikasi kontrak NASA dengan fixture, pagination, URL allowlist,
batas input dan pembatalan. Browser menguji formulir, navigasi hasil, dan
keterangan dengan fixture. Tes HTTP menegakkan akses Lunar sebelum provider.
Uji lokal dengan transport Node melalui proxy dan CA Cloud menerima 24
entri halaman Perseverance langsung dari NASA.
APOD, Near-Earth Objects, dan DONKI belum tersedia dari port ini. Uji akses
APOD dengan DEMO_KEY mengalami timeout lalu HTTP 503. Produksi dan akses
akun nyata belum diuji.
