# IP & ASN Intelligence

IP & ASN Intelligence · Tools · Online · Kontrak v1. Branch feat/ip-asn-intelligence. Baseline Lunar cf6edcc91adb2924f7d9363051a970b983fc223e.

## Cakupan port

Asu b4b14f40693d3d6e1a02d3061e033a40b8c98e2f memakai IPinfo Lite dengan kredensial server. Implementasi mandiri Lunar memakai data routing RIPEstat. Masukan IPv4/IPv6 menampilkan prefix yang mencakup alamat, status pengumuman BGP, ASN asal dan nama operator. Masukan ASN menampilkan operator dan status pengumuman ASN. Cakupan hasil adalah routing publik. Geolokasi, identitas pengguna, fingerprint, DNS dan pemindaian host berada di luar port. Status BGP menggambarkan observasi provider pada snapshotnya. Pengukuran konektivitas host tidak dilakukan. [Backend Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/lib/ipinfo-intelligence.js) · [UI Asu](https://github.com/akidwush/Asu-memek-work-bangsat/blob/b4b14f40693d3d6e1a02d3061e033a40b8c98e2f/assets/js/features/ip-intelligence.js)

Tampilan dan TXT mencantumkan RIPEstat sebagai sumber. Request menyertakan identitas aplikasi lunar-tools. RIPEstat meminta pengguna rutin di atas 1.000 request per hari untuk menghubungi mereka dan membatasi konkurensi per alamat. Kapasitas volume tinggi belum diuji. [Prefix Overview](https://stat.ripe.net/docs/data-api/api-endpoints/prefix-overview/) · [AS Overview](https://stat.ripe.net/docs/data-api/api-endpoints/as-overview/) · [Ketentuan API RIPEstat](https://stat.ripe.net/docs/data-api/ripestat-data-api/)

## Alur dan batas

- Pencarian dipicu saat pengguna memasukkan alamat atau ASN sendiri dan menekan **Cari di RIPEstat**. Form menjelaskan bahwa masukan dikirim ke RIPEstat. Hasil dapat disalin dan diunduh sebagai TXT.
- POST /api/tools/ip-asn-intelligence/execute memakai pemeriksaan origin, sesi, status aktif, maintenance, dan hak akses Lunar. JSON maksimal 256 byte, hanya berisi query hingga 64 karakter. Validasi menolak URL, CIDR sebagai masukan, hostname, alamat privat, link-local, dokumentasi, multicast, IPv4-mapped dan rentang tunnel yang dibatasi. ASN privat, dokumentasi dan reserved juga ditolak.
- Satu JSON request HTTPS per pencarian. Prefix Overview memakai max_related=0. Host dan path tetap, redirect ditolak, header pengguna tidak diteruskan. Respons dibatasi 64 KiB. Prefix harus mencakup alamat yang diminta. Hasil menampilkan hingga 16 ASN asal dengan pesan jika terpotong.
- Enam eksekusi per menit per alamat klien melalui limiter Lunar, empat panggilan upstream serentak per instance dan tenggat server 8 detik. Penghitung bersifat in-memory pada tiap instance. Browser memakai tenggat 16 detik dan membatalkan saat input berubah atau halaman ditutup. Respons 429 memakai saran tunggu dari Retry-After jika tersedia. Query tidak disimpan di aplikasi dan percobaan ulang bersifat manual.
- Registry dan sinkronisasi owner memakai kategori Tools, akses Member, dan status awal nonaktif. Database, SQL, konfigurasi deployment dan dependensi npm tidak berubah.

## Berkas

| Area | Perubahan |
| --- | --- |
| Backend | input.ts memeriksa literal IP, ASN dan prefix. route.ts menangani HTTP, batas dan normalisasi hasil. Scope rate limit dan registry ditambah lewat infrastruktur bersama. |
| Frontend | ToolPage.tsx dan styles.css memakai Studio, clipboard, unduhan dan token dashboard Lunar. Registry dan ikon katalog menambah satu ID. |
| Validasi | route.test.ts, satu skenario integrasi HTTP dan ip-asn-browser.spec.ts. CI Core dan Chromium menjalankan tes baru. |

## Bukti

Tiga smoke test adapter menghasilkan HTTP 200 pada RIPEstat nyata. IPv4 140.78.90.50 mengembalikan 140.78.0.0/16 dan AS1205. IPv6 2001:4860:4860::8888 mengembalikan 2001:4860::/32 dan AS15169. AS1205 menampilkan JKU-LINZ-AS - University Linz. Waktu panggilan Cloud sekitar 1.628, 529, dan 670 ms, masing-masing satu sampel.

Tujuh tes adapter memasukkan kasus privat, target tidak valid, prefix palsu, batas ukuran, timeout, cancel, konkurensi dan 429. Integrasi HTTP memeriksa akses guest, Member, status nonaktif, maintenance, input invalid dan limiter pada server hasil kompilasi. Chromium memakai fixture RIPEstat deterministik dengan adapter asli. Pemeriksaan desain awal menemukan link sumber lebih pendek dari target sentuh 44 px. Target disesuaikan dan suite dijalankan ulang. Screenshot 390 dan 1440 px tersedia sebagai local/ip-asn-390.png dan local/ip-asn-1440.png di artefak CI. Status build, commit, PR dan preview dicatat di draft PR. Jaringan produksi, beban lintas instance dan perangkat fisik belum diuji.

Uji pembatalan awal menemukan tombol yang dipakai ulang React dapat berubah menjadi submit sebelum aksi klik bawaan browser selesai. Tombol aksi dan pembatalan kini memiliki key terpisah, dan pembatalan mencegah aksi bawaan klik. Uji memastikan tombol **Batalkan** tidak mengirim permintaan kedua, hasil yang terlambat tidak tampil, serta percobaan ulang manual tetap berhasil.
