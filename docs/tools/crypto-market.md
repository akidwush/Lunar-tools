# Crypto Market Scanner

`crypto-market` · Tools · offline · kontrak v1 · default Member, nonaktif

Masukkan JSON dengan kunci `m15`, `h1`, dan `d1`. Setiap nilai berisi 55–1.000
baris OHLCV dalam bentuk `[waktuBuka, buka, tinggi, rendah, tutup, volume,
waktuTutup]`. Waktu memakai epoch milidetik, dengan waktu tutup inklusif
seperti Binance Spot. Baris harus berurutan. Candle yang masih terbuka
dilewati dan tidak masuk minimum 55 candle per interval. Batas file 512 KiB.

Port TypeScript mengambil algoritma
[Asu d7ebeee](https://github.com/akidwush/Asu-memek-work-bangsat/blob/d7ebeeed21e9c205fb3105ed5adc3af15cd0ee6f/lib/crypto-market.js#L49)
untuk EMA 9/21/50, RSI 14, ATR 14, MACD 12/26/9, volume relatif 20 candle,
support/resistance 48 candle, bias mikro/makro, dan referensi volatilitas.
Candle, perhitungan, pratinjau, dan ekspor JSON berada di browser. Data yang
tidak valid menampilkan interval dan alasan penolakan. Analisis sinkron
memproses paling banyak 3.000 candle. Impor file yang lebih baru menggantikan
hasil baca sebelumnya.

Sumber first-party yang sama dengan checklist Asu. Tidak membawa gambar,
SDK, kredensial, atau aset tambahan. Tampilan daftar pasar, trending,
dominasi BTC, dan data pasar langsung masih memerlukan kontrak provider.
Uji browser memakai candle sintetis dan memeriksa unduhan JSON.
