# LUNAR TOOLS — ZERO GIMMICK POLICY

**MANDATORY — PROJECT-WIDE ENGINEERING RULE**

Berlaku bagi semua AI agent, developer, dan kontributor.

## One function. One purpose. One canonical control.

Setiap elemen interaktif harus mengerjakan tindakan nyata, unik dalam konteksnya, bermanfaat, dan bisa diuji.

Dilarang membuat kontrol dengan aksi identik dalam satu konteks, kartu tool atau rute duplikat, serta menu, tab, shortcut, atau fitur bernama berbeda yang hanya mengulang tindakan yang sama. Dilarang menampilkan tombol tanpa handler, placeholder, “Coming soon” sebagai fitur aktif, atau halaman kosong sebagai fitur selesai.

Dilarang memalsukan statistik, progress, preview, engine, dan status. Pengaturan, slider, serta toggle harus memengaruhi proses yang sesuai. Unduh harus menghasilkan file valid. Engine tidak boleh menyamarkan fixture, interpolasi, data tetap, atau input asli sebagai hasil pemrosesan. Engine kedua harus memiliki perbedaan teknis yang teruji.

## Navigasi kanonis

Setiap tool memiliki satu ID dan rute kanonis. Back, Home, dan navigasi aksesibel tetap tersedia ketika tujuan atau konteksnya berbeda. Pastikan penghapusan duplikasi tidak memutus keyboard, deep link yang masih didukung, atau entitlement.

## Syarat penambahan fitur

Sebelum menambah kontrol, jawab masalah apa yang diselesaikan, apakah fungsinya sudah ada, apakah ada rute atau handler yang sama, apakah kontrol yang ada bisa dipakai, dan bagaimana membuktikan bahwa fungsi baru berjalan. Jika salah satu jawaban belum jelas, selesaikan itu sebelum menambah fitur.

## Ruang kerja dan enforcement

Utamakan kanvas dan kontrol kerja. Kurangi kartu bertumpuk, garis dekoratif, banner berulang, label serta deskripsi yang tidak membantu tindakan. Pertahankan fokus, seleksi, petunjuk, dan handle yang fungsional. Pelanggaran kebijakan memblokir rilis. Perbaiki pelanggaran sebelum menandai PR siap ditinjau.
