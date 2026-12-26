# Virus Scan

`virus-scan` · tools · offline · kontrak v1

Port pemeriksaan lokal dari [Asu-memek-work-bangsat d7ebeee](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeee/assets/apps/virus-scan/engine.js).
Engine rujukan juga identik di dika-nexora-ganteng db0caaa. Lunar memakai
TypeScript dan formulir Lunar, dengan hasil yang dapat diunduh dalam JSON.
Registrasi awal Member dan nonaktif. Tidak ada endpoint atau provider baru.

- URL HTTP(S) diperiksa dari bentuk alamat, termasuk IP literal, port,
  kredensial, punycode dan petunjuk target unduhan. Tool tidak membuka URL.
  Laporan menyimpan origin dan ukuran path; nilai kredensial, path, query
  dan fragmen tidak dimasukkan.
- Domain diperiksa dari struktur label. IP dan format hash diperiksa tanpa
  memberi skor atau klaim reputasi. Tool tidak meminta DNS atau WHOIS.
- Worker membaca file hingga 32 MiB. Ambang skor mengikuti sumber: 3 dan 7.
  Cek mencakup ekstensi, signature, MIME, pola script, entropi sampel hingga
  256 KiB, dan SHA-256 seluruh file melalui Web Crypto. Pola teks dibatasi
  pada sampel awal 1,25 MiB dan akhir 256 KiB. File tidak dibuka, dijalankan,
  diekstrak ataupun diunggah. Batalkan menghentikan worker.

False positive tetap mungkin. Tool ini tidak mengklaim mengonfirmasi malware
atau reputasi. Asset worker dimuat dari origin Lunar. Tes unit memeriksa bobot,
normalisasi IP, hash, signature dan SHA-256. Tes browser menjalankan input URL,
file, unduh JSON dan memantau request keluar dari origin pada Chromium.
