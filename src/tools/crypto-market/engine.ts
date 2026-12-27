// Closed-candle indicators and scoring from Asu lib/crypto-market.js (d7ebeee).
export const timeframes = [
  { id: 'm15', label: '15 menit', interval: 900_000 },
  { id: 'h1', label: '1 jam', interval: 3_600_000 },
  { id: 'd1', label: 'Harian', interval: 86_400_000 },
] as const;
export const MAX_DATA_BYTES = 512 * 1024;
type Candle = { high: number; low: number; close: number; volume: number; closeTime: number };

function number(value: unknown) {
  return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
}

function readCandles(input: unknown, interval: number, now: number): Candle[] {
  if (!Array.isArray(input) || input.length > 1000) throw Error('Gunakan array dengan maksimal 1.000 candle.');
  const candles: Candle[] = [];
  let previous = -1;
  for (const item of input as unknown[]) {
    if (!Array.isArray(item) || item.length < 7) throw Error('Baris OHLCV tidak lengkap.');
    const [openTime, open, high, low, close, volume, closeTime] = item.slice(0, 7).map(number);
    if (![open, high, low, close, volume].every((value) => Number.isFinite(value) && value <= 1e100) ||
        low < 1e-100 || high < Math.max(open, close) || low > Math.min(open, close) || volume < 0 || (volume > 0 && volume < 1e-100) ||
        !Number.isSafeInteger(openTime) || !Number.isSafeInteger(closeTime) ||
        openTime <= previous || closeTime - openTime !== interval - 1 || closeTime > 8.64e15) {
      throw Error('Urutkan candle OHLCV berdasarkan waktu dan gunakan interval yang sesuai.');
    }
    previous = openTime;
    if (closeTime <= now) candles.push({ high, low, close, volume, closeTime });
  }
  if (candles.length < 55) throw Error('Sediakan minimal 55 candle tertutup.');
  return candles;
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function emaSeries(values: number[], period: number) {
  const output = [average(values.slice(0, period))];
  const multiplier = 2 / (period + 1);
  for (const value of values.slice(period)) {
    const previous = output[output.length - 1];
    output.push((value - previous) * multiplier + previous);
  }
  return output;
}

const ema = (values: number[], period: number) => emaSeries(values, period).at(-1)!;

function wilder(values: number[], period = 14) {
  let current = average(values.slice(0, period));
  for (const value of values.slice(period)) current = (current * (period - 1) + value) / period;
  return current;
}

function direction(score: number, threshold: number): 'bullish' | 'bearish' | 'neutral' {
  return score >= threshold ? 'bullish' : score <= -threshold ? 'bearish' : 'neutral';
}

function analyze(candles: Candle[], interval: number, now: number) {
  const closes = candles.map(({ close }) => close), latest = candles[candles.length - 1];
  const changes = closes.slice(1).map((close, index) => close - closes[index]);
  const gains = wilder(changes.map((change) => Math.max(0, change)));
  const losses = wilder(changes.map((change) => Math.max(0, -change)));
  const rsi14 = losses === 0 ? 100 : 100 - 100 / (1 + gains / losses);
  const atr = wilder(candles.slice(1).map(({ high, low }, index) =>
    Math.max(high - low, Math.abs(high - closes[index]), Math.abs(low - closes[index]))));
  const ema9 = ema(closes, 9), ema21 = ema(closes, 21), ema50 = ema(closes, 50);
  const fast = emaSeries(closes, 12);
  const macdSeries = emaSeries(closes, 26).map((slow, index) => fast[index + 14] - slow);
  const line = macdSeries.at(-1)!, signal = ema(macdSeries, 9), histogram = line - signal;
  const recent = candles.slice(-48);
  const support = Math.min(...recent.map(({ low }) => low));
  const resistance = Math.max(...recent.map(({ high }) => high));
  const volumeAverage = average(candles.slice(-21, -1).map(({ volume }) => volume));
  const volumeRatio = volumeAverage ? latest.volume / volumeAverage : null;
  const score = (latest.close > ema21 ? 1 : -1) + (ema9 > ema21 ? 1 : -1) + (ema21 > ema50 ? 1 : -1)
    + (rsi14 >= 52 && rsi14 <= 70 ? 1 : rsi14 <= 48 && rsi14 >= 30 ? -1 : 0) + (histogram > 0 ? 1 : -1);
  const flags = [];
  if (rsi14 >= 70) flags.push('RSI overbought');
  if (rsi14 <= 30) flags.push('RSI oversold');
  if (volumeRatio !== null && volumeRatio < 0.7) flags.push('Volume di bawah rata-rata');
  if (volumeRatio !== null && volumeRatio > 1.5) flags.push('Volume meningkat');
  return {
    bias: direction(score, 3), score, confluence: Math.abs(score) * 20, close: latest.close,
    change: (latest.close - closes[closes.length - 5]) / closes[closes.length - 5] * 100,
    ema9, ema21, ema50, rsi14, macd: { line, signal, histogram }, atr, atrPercent: atr / latest.close * 100,
    volumeRatio, support, resistance, flags, candles: candles.length,
    closedAt: new Date(latest.closeTime).toISOString(), stale: now - latest.closeTime > interval * 3,
  };
}

function combine(parts: ReturnType<typeof analyze>[]) {
  const score = parts.reduce((sum, item) => sum + item.score, 0);
  return {
    bias: direction(score, parts.length * 3), score,
    confluence: Math.round(Math.abs(score) / (parts.length * 5) * 100),
    aligned: parts[0].bias !== 'neutral' && parts.every(({ bias }) => bias === parts[0].bias),
  };
}

export function scanMarket(source: string, now = Date.now()) {
  if (new TextEncoder().encode(source).length > MAX_DATA_BYTES) throw Error('Batas data OHLCV adalah 512 KiB.');
  let json: unknown;
  try { json = JSON.parse(source); } catch { throw Error('Data OHLCV harus berupa JSON yang valid.'); }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw Error('Gunakan objek dengan kunci m15, h1, dan d1.');
  const input = json as Record<string, unknown>;
  const reports = timeframes.map(({ id, label, interval }) => {
    try {
      return { id, label, ...analyze(readCandles(input[id], interval, now), interval, now) };
    } catch (error) {
      throw Error(label + ' · ' + (error instanceof Error ? error.message : 'Data tidak valid.'));
    }
  });
  const [m15, h1, d1] = reports;
  const micro = combine([m15, h1]), macro = combine([d1]);
  const volatility = h1.atr || h1.close * 0.01;
  const warnings = [...new Set(reports.flatMap(({ flags }) => flags))];
  if (!micro.aligned) warnings.unshift('Timeframe 15m dan 1h belum selaras');
  if (reports.some(({ stale }) => stale)) warnings.unshift('Sebagian candle terlambat diperbarui');
  return {
    reports, micro, macro, warnings,
    risk: {
      volatility: h1.atrPercent < 1 ? 'rendah' : h1.atrPercent < 2.5 ? 'sedang' : 'tinggi',
      bullishInvalidation: Math.max(h1.support, h1.close - volatility * 1.5),
      bearishInvalidation: Math.min(h1.resistance, h1.close + volatility * 1.5),
      upsideReference: Math.max(h1.resistance, h1.close + volatility * 2),
      downsideReference: Math.min(h1.support, h1.close - volatility * 2),
      macroSupport: d1.support,
      macroResistance: d1.resistance,
    },
  };
}
