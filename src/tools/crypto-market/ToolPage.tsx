import { ToolFileInput } from '../shared/tool-file-input';
import { useRef, useState } from 'react';
import { save, Studio } from '../shared/Local';
import { MAX_DATA_BYTES, scanMarket } from './engine';
import './styles.css';

const format = new Intl.NumberFormat('id-ID', { maximumSignificantDigits: 8 });
const biasName = { bullish: 'Bullish', bearish: 'Bearish', neutral: 'Netral' };

function Metrics({ values }: { values: [string, number | string | null][] }) {
  return <dl className="crypto-metrics">{values.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{typeof value === 'number' ? format.format(value) : value ?? '—'}</dd>
  </div>)}</dl>;
}

export default function CryptoMarket() {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ReturnType<typeof scanMarket>>();
  const upload = useRef(0);

  function edit(value: string) {
    upload.current++;
    setSource(value);
    setError('');
    setResult(undefined);
  }

  async function read(file: File) {
    edit('');
    const request = upload.current;
    try {
      if (file.size > MAX_DATA_BYTES) throw Error('Batas data OHLCV adalah 512 KiB.');
      const data = await file.text();
      if (request === upload.current) edit(data);
    } catch (failure) {
      if (request === upload.current) setError(failure instanceof Error ? failure.message : 'Gagal membaca JSON.');
    }
  }

  return <Studio title="Crypto Market Scanner">
    <label>File OHLCV<ToolFileInput accept=".json,application/json" onChange={(event) => {
      const file = event.target.files?.[0];
      if (file) void read(file);
      event.target.value = '';
    }} /></label>
    <label>JSON OHLCV (m15, h1, d1)<textarea value={source} rows={5} maxLength={MAX_DATA_BYTES}
      spellCheck={false} onChange={(event) => edit(event.target.value)} /></label>
    <button className="primary" type="button" disabled={!source.trim()} onClick={() => {
      setError('');
      try { setResult(scanMarket(source)); } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Analisis candle gagal.');
      }
    }}>Analisis candle</button>
    {error && <p role="alert">{error}</p>}
    {result && <div className="crypto-result">
      <Metrics values={[
        ['Bias mikro', biasName[result.micro.bias]], ['Konfluensi mikro', result.micro.confluence + '%'],
        ['Bias makro', biasName[result.macro.bias]], ['Konfluensi makro', result.macro.confluence + '%'],
        ['Volatilitas', result.risk.volatility],
      ]} />
      {result.reports.map((row, index) => <details key={row.id} open={index === 0}>
        <summary>{row.label} · {biasName[row.bias]}</summary>
        <Metrics values={[
          ['Penutupan', row.close], ['Perubahan 5 candle (%)', row.change], ['EMA 9', row.ema9],
          ['EMA 21', row.ema21], ['EMA 50', row.ema50], ['RSI 14', row.rsi14], ['MACD', row.macd.line],
          ['Sinyal MACD', row.macd.signal], ['Histogram MACD', row.macd.histogram], ['ATR 14', row.atr],
          ['ATR (%)', row.atrPercent], ['Volume relatif', row.volumeRatio], ['Support', row.support],
          ['Resistance', row.resistance], ['Candle tertutup', row.candles], ['Penutupan terakhir', row.closedAt],
        ]} />
      </details>)}
      <details>
        <summary>Referensi risiko</summary>
        <Metrics values={[
          ['Invalidasi bullish', result.risk.bullishInvalidation], ['Invalidasi bearish', result.risk.bearishInvalidation],
          ['Referensi atas', result.risk.upsideReference], ['Referensi bawah', result.risk.downsideReference],
          ['Support makro', result.risk.macroSupport], ['Resistance makro', result.risk.macroResistance],
        ]} />
      </details>
      {!!result.warnings.length && <ul>{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
      <button type="button" onClick={() => save(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }),
        'lunar-analisis-candle.json')}>Unduh hasil JSON</button>
    </div>}
  </Studio>;
}
