import { useEffect, useRef, useState } from 'react';
import { Copy, Studio, save } from '../shared/Local';
import './styles.css';

type Origin = { asn: number; operator: string | null };
type Result = { resource: string; announced: boolean; provider: 'RIPEstat' } & (
  { kind: 'ip'; prefix: string; origins: Origin[]; originsTruncated: boolean } |
  ({ kind: 'asn' } & Origin)
);

function isOrigin(value: unknown): value is Origin {
  return !!value && typeof value === 'object' && 'asn' in value && typeof value.asn === 'number'
    && Number.isInteger(value.asn) && 'operator' in value && (value.operator === null || typeof value.operator === 'string');
}

function isResult(value: unknown): value is Result {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('resource' in value) || typeof value.resource !== 'string'
    || !('announced' in value) || typeof value.announced !== 'boolean' || !('provider' in value) || value.provider !== 'RIPEstat') return false;
  if (value.kind === 'asn') return isOrigin(value);
  return value.kind === 'ip' && 'prefix' in value && typeof value.prefix === 'string' &&
    'origins' in value && Array.isArray(value.origins) && value.origins.every(isOrigin) &&
    'originsTruncated' in value && typeof value.originsTruncated === 'boolean';
}

const statusText = (announced: boolean) => announced ? 'Diumumkan di BGP' : 'Tidak diumumkan di BGP';

function responseError(status: number, data: unknown) {
  if (status === 400) return 'Masukkan IPv4, IPv6, atau ASN publik yang valid.';
  if (status === 403 || status === 401) return 'Akses IP & ASN Intelligence tidak diizinkan.';
  if (status === 429) {
    const retry = data && typeof data === 'object' && 'retryAfterSeconds' in data ? data.retryAfterSeconds : null;
    return typeof retry === 'number' && Number.isSafeInteger(retry) && retry > 0
      ? `Batas RIPEstat tercapai. Coba lagi setelah ${Math.ceil(retry / 60)} menit.`
      : 'Terlalu banyak permintaan. Tunggu sebentar sebelum mencoba lagi.';
  }
  if (status === 504) return 'RIPEstat melewati batas waktu. Coba lagi.';
  if (status === 503) return 'Pencarian sedang tidak tersedia. Coba lagi nanti.';
  return 'Hasil dari RIPEstat belum dapat dimuat. Coba lagi.';
}

function Report({ result }: { result: Result }) {
  const origins = result.kind === 'asn' ? [result] : result.origins;
  const report = [
    result.resource, statusText(result.announced),
    ...(result.kind === 'ip' ? [`Prefix: ${result.prefix}`] : []),
    ...origins.map(origin => `AS${origin.asn} · ${origin.operator ?? 'Nama operator tidak tersedia'}`),
    ...(result.kind === 'ip' && result.originsTruncated ? ['Hanya 16 ASN pertama ditampilkan.'] : []),
    'Sumber: RIPEstat',
  ].join('\n');

  return (
    <section className="ip-asn-report" aria-labelledby="ip-asn-result">
      <h3 id="ip-asn-result">{result.resource}</h3>
      <p role="status">{statusText(result.announced)}</p>
      <dl>
        {result.kind === 'ip' && <div><dt>Prefix</dt><dd>{result.prefix}</dd></div>}
        {origins.map(origin => <div key={origin.asn}>
          <dt>AS{origin.asn}</dt><dd>{origin.operator ?? 'Nama operator tidak tersedia'}</dd>
        </div>)}
      </dl>
      {result.kind === 'ip' && result.originsTruncated && <p>Hanya 16 ASN pertama ditampilkan.</p>}
      <p>Sumber <a className="ip-asn-source" href="https://stat.ripe.net/" target="_blank" rel="noopener noreferrer">RIPEstat</a></p>
      <div className="pair">
        <Copy value={report} />
        <button type="button" onClick={() => save(new Blob([report + '\n'], { type: 'text/plain;charset=utf-8' }), 'lunar-ip-asn.txt')}>Unduh TXT</button>
      </div>
    </section>
  );
}

export default function IpAsnIntelligence() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<Result>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  function cancel() {
    active.current?.abort();
    active.current = null;
    setPending(false);
  }

  async function lookup() {
    if (active.current || !query.trim()) return;
    const job = new AbortController();
    const deadline = AbortSignal.timeout(16_000);
    active.current = job;
    setPending(true);
    setResult(undefined);
    setError('');
    try {
      const response = await fetch('/api/tools/ip-asn-intelligence/execute', {
        method: 'POST', credentials: 'same-origin', signal: AbortSignal.any([job.signal, deadline]),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.trim() }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (active.current !== job || job.signal.aborted) return;
      if (deadline.aborted) throw Error('Pencarian melewati batas waktu. Coba lagi.');
      if (!response.ok) throw Error(responseError(response.status, data));
      if (!isResult(data)) throw Error('Hasil dari RIPEstat tidak dapat dibaca.');
      setResult(data);
    } catch (error) {
      if (active.current === job && !job.signal.aborted) {
        setError(deadline.aborted ? 'Pencarian melewati batas waktu. Coba lagi.'
          : error instanceof Error && !(error instanceof TypeError) ? error.message : 'Koneksi terputus. Coba lagi.');
      }
    } finally {
      if (active.current === job) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <Studio title="IP & ASN Intelligence">
      <form className="ip-asn-form" onSubmit={(event) => { event.preventDefault(); void lookup(); }}>
        <label>IPv4, IPv6, atau ASN publik
          <input name="network-resource" value={query} maxLength={64} autoComplete="off" autoCapitalize="none" spellCheck={false}
            aria-describedby="ip-asn-disclosure" onChange={event => {
              cancel();
              setQuery(event.target.value);
              setResult(undefined);
              setError('');
            }} />
        </label>
        <p id="ip-asn-disclosure">Pencarian mengirim alamat IP atau ASN yang Anda masukkan ke RIPEstat.</p>
        {pending
          ? <button key="cancel" type="button" onClick={(event) => { event.preventDefault(); cancel(); }}>Batalkan</button>
          : <button key="lookup" className="primary" type="submit" disabled={!query.trim()}>Cari di RIPEstat</button>}
      </form>
      {pending && <p role="status">Mencari data routing…</p>}
      {error && <p role="alert">{error}</p>}
      {result && <Report result={result} />}
    </Studio>
  );
}
