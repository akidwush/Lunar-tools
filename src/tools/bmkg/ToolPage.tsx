import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useEffect, useRef, useState } from 'react';
import { Studio } from '../shared/Local';
import { load, field } from './api';
const feeds = {
  latest: 'Gempa terbaru',
  recent: 'Gempa M5+',
  felt: 'Gempa dirasakan',
  weather: 'Prakiraan 3 hari',
  alerts: 'Peringatan dini cuaca',
};
function official(value: string) {
  try {
    const u = new URL(value);
    return u.origin === 'https://www.bmkg.go.id' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}
export default function Bmkg() {
  const [section, choose] = useState('latest'),
    [adm4, code] = useState(() => {
      try {
        return localStorage.getItem('lunar.bmkg.adm4') || '';
      } catch {
        return '';
      }
    });
  const [result, set] = useState<Awaited<ReturnType<typeof load>>>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const active = useRef<AbortController | null>(null);
  function cancel() {
    active.current?.abort();
    active.current = null;
    wait(false);
  }
  useEffect(() => () => active.current?.abort(), []);
  async function request() {
    cancel();
    fail('');
    set(undefined);
    if (section === 'weather' && !/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(adm4.trim()))
      return fail('Gunakan format ADM4 31.71.03.1001.');
    const c = new AbortController();
    active.current = c;
    wait(true);
    try {
      const value = await load(section, adm4.trim(), c.signal);
      if (c.signal.aborted) return;
      set(value);
      if (section === 'weather')
        try {
          localStorage.setItem('lunar.bmkg.adm4', adm4.trim());
        } catch {}
    } catch (e) {
      if (!c.signal.aborted)
        fail(
          (e instanceof Error && !(e instanceof TypeError || e instanceof SyntaxError) && e.message) ||
            'Tidak dapat memuat data BMKG.',
        );
    } finally {
      if (active.current === c) cancel();
    }
  }
  return (
    <Studio title="BMKG Indonesia">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void request();
        }}
      >
        <label>
          Data
          <LunarSelect
            value={section}
            onValueChange={selectedValue => {
              cancel();
              set(undefined);
              fail('');
              choose(selectedValue);
            }}
          >
            {Object.entries(feeds).map(([id, name]) => (
              <LunarOption key={id} value={id}>
                {name}
              </LunarOption>
            ))}
          </LunarSelect>
        </label>
        {section === 'weather' && (
          <label>
            Kode wilayah ADM4
            <input
              value={adm4}
              maxLength={13}
              required
              onChange={(e) => {
                cancel();
                set(undefined);
                code(e.target.value);
              }}
            />
          </label>
        )}
        <button className="primary" disabled={busy}>
          {busy ? 'Memuat…' : result ? 'Perbarui' : 'Lihat data'}
        </button>
        {busy && (
          <button type="button" onClick={cancel}>
            Batalkan
          </button>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {result?.location && <h3>{result.location}</h3>}
      {result && !result.list.length && <p>Tidak ada data pada umpan ini.</p>}
      {result?.list.map((item, i) => {
        const f = (k: string) => field(item, k),
          link = official(f('link'));
        return (
          <article key={i} className="pt-3 space-y-2 break-words">
            {section === 'weather' ? (
              <>
                <time>{f('localDateTime')}</time>
                <h3 className="text-lg">
                  {f('temperatureC') || '—'} °C · {f('weather')}
                </h3>
                <p>
                  Kelembapan {f('humidityPct') || '—'}% · Angin {f('windKmh') || '—'} km/j{' '}
                  {f('windDirection')}
                </p>
                <p>
                  Jarak pandang {f('visibility') || '—'} · Hujan {f('precipitationMm') || '—'} mm
                </p>
              </>
            ) : section === 'alerts' ? (
              <>
                <h3 className="font-semibold">{f('title')}</h3>
                <time>{f('publishedAt')}</time>
                <p>{f('description')}</p>
                {link && (
                  <a className="block" href={link} target="_blank" rel="noreferrer">
                    Detail BMKG
                  </a>
                )}
              </>
            ) : (
              <>
                <time>
                  {f('date')} {f('time')}
                </time>
                <h3 className="text-lg">
                  M {f('magnitude') || '—'} · {f('depth')}
                </h3>
                <p>{f('region')}</p>
                <p>
                  {f('latitude')} · {f('longitude')}
                </p>
                {f('potential') && <p>{f('potential')}</p>}
                {f('felt') && <p>{f('felt')}</p>}
              </>
            )}
          </article>
        );
      })}
      <a href="https://data.bmkg.go.id/" rel="noreferrer" target="_blank">
        Sumber BMKG
      </a>
    </Studio>
  );
}
