import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useState } from 'react';
import { Studio } from '../shared/Local';
import { calculateWinrate } from './engine';
import './styles.css';

const count = new Intl.NumberFormat('id-ID');
const rate = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 });

export default function WinrateCalculator() {
  const [mode, setMode] = useState<'wins' | 'rate'>('wins');
  const [total, setTotal] = useState('');
  const [wins, setWins] = useState('');
  const [current, setCurrent] = useState('');
  const [target, setTarget] = useState('');
  const [result, setResult] = useState<ReturnType<typeof calculateWinrate>>();
  const [error, setError] = useState('');

  return (
    <Studio title="Kalkulator Win Rate">
      <form onChange={() => { setError(''); setResult(undefined); }} onSubmit={(event) => {
        event.preventDefault();
        try {
          setResult(calculateWinrate(mode === 'wins' ? { mode, total, wins, target } : { mode, total, rate: current, target }));
          setError('');
        } catch (cause) {
          setResult(undefined);
          setError(cause instanceof Error ? cause.message : 'Masukan tidak valid.');
        }
      }}>
        <label>Data awal
          <LunarSelect value={mode} onValueChange={selectedValue => {
            setMode(selectedValue === 'rate' ? 'rate' : 'wins');
            setError('');
            setResult(undefined);
          }}>
            <LunarOption value="wins">Jumlah kemenangan</LunarOption>
            <LunarOption value="rate">Persentase win rate</LunarOption>
          </LunarSelect>
        </label>
        <div className="pair">
          <label>Jumlah pertandingan
            <input inputMode="numeric" required value={total} maxLength={8} onChange={(event) => setTotal(event.target.value)} />
          </label>
          {mode === 'wins' ? (
            <label>Jumlah kemenangan
              <input inputMode="numeric" required value={wins} maxLength={8} onChange={(event) => setWins(event.target.value)} />
            </label>
          ) : (
            <label>Win rate saat ini (%)
              <input type="number" inputMode="decimal" required step="0.01" value={current} onChange={(event) => setCurrent(event.target.value)} />
            </label>
          )}
        </div>
        <label>Target win rate (%)
          <input type="number" inputMode="decimal" required step="0.01" value={target} onChange={(event) => setTarget(event.target.value)} />
        </label>
        <button type="submit" className="primary">Hitung kemenangan</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className="winrate-result" role="status">
          {result.status === 'unreachable' ? <p>Target 100% tidak dapat dicapai jika sudah ada kekalahan.</p> : (
            <p><strong>{count.format(result.needed)}</strong> kemenangan beruntun</p>
          )}
          <dl>
            <div><dt>Win rate saat ini</dt><dd>{rate.format(result.currentRate)}%</dd></div>
            {result.projectedRate !== null && <div><dt>Win rate setelahnya</dt><dd>{rate.format(result.projectedRate)}%</dd></div>}
          </dl>
        </div>
      )}
    </Studio>
  );
}
