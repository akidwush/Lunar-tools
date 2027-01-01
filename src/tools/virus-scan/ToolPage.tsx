import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import { useEffect, useRef, useState } from 'react';
import { save, Studio } from '../shared/Local';
import { inspectText, MAX_BYTES, type Mode, type Report } from './engine.ts';
import type { WorkerResult } from './worker.ts';
import './styles.css';

const names = { url: 'URL', domain: 'Domain', ip: 'Alamat IP', hash: 'Hash', file: 'File' } satisfies Record<Mode, string>;
const levels = { ok: 'Sesuai', info: 'Info', warn: 'Periksa', alert: 'Perhatian' };
const facts: Record<string, string> = {
  hostname: 'Hostname', protocol: 'Protokol', port: 'Port', pathLength: 'Panjang path',
  labels: 'Label domain', tld: 'TLD', length: 'Panjang', version: 'Versi',
  classification: 'Klasifikasi', type: 'Jenis hash', extension: 'Ekstensi', size: 'Ukuran (byte)',
  browserMime: 'MIME browser', detectedType: 'Tipe signature', detectedMime: 'MIME signature',
  entropy: 'Entropi (bit/byte)', sha256: 'SHA-256', magicNumber: 'Byte awal',
};

function isMode(value: string): value is Mode { return Object.hasOwn(names, value); }

export default function VirusScan() {
  const [mode, setMode] = useState<Mode>('url');
  const [input, setInput] = useState('');
  const [file, setFile] = useState<File>();
  const [pending, setPending] = useState(false);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState('');
  const active = useRef<Worker>(null);

  useEffect(() => () => active.current?.terminate(), []);

  function stop() {
    active.current?.terminate();
    active.current = null;
    setPending(false);
  }

  function reset() {
    setReport(undefined);
    setError('');
  }

  function run() {
    reset();
    if (mode !== 'file') {
      try { setReport(inspectText(mode, input)); }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Input tidak dapat diperiksa.'); }
      return;
    }
    if (!file || !file.size || file.size > MAX_BYTES) {
      setError('Pilih file berisi data hingga 32 MiB.');
      return;
    }
    try {
      const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      active.current = worker;
      setPending(true);
      worker.onmessage = ({ data }: MessageEvent<WorkerResult>) => {
        if (active.current !== worker) return;
        stop();
        if ('report' in data) setReport(data.report);
        else setError(data.error);
      };
      worker.onerror = () => {
        if (active.current !== worker) return;
        stop();
        setError('Pemeriksaan file gagal.');
      };
      worker.postMessage(file);
    } catch {
      stop();
      setError('Browser tidak dapat memulai pemeriksaan file.');
    }
  }

  return (
    <Studio title="Virus Scan">
      <form onSubmit={(event) => { event.preventDefault(); run(); }}>
        <label>Jenis pemeriksaan
          <LunarSelect value={mode} disabled={pending} onValueChange={selectedValue => {
            const choice = selectedValue;
            if (!isMode(choice)) return;
            setMode(choice); setInput(''); setFile(undefined); reset();
          }}>
            {Object.entries(names).map(([key, title]) => <LunarOption key={key} value={key}>{title}</LunarOption>)}
          </LunarSelect>
        </label>
        {mode === 'file'
          ? <label>File · Maksimal 32 MiB<ToolFileInput key="file" disabled={pending}
            onChange={(event) => { setFile(event.target.files?.[0]); reset(); }} /></label>
          : <label>{names[mode]}<input value={input} maxLength={2048} onChange={(event) => { setInput(event.target.value); reset(); }} /></label>}
        {pending
          ? <button type="button" onClick={stop}>Batalkan pemeriksaan</button>
          : <button className="primary" type="submit">Periksa lokal</button>}
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <section className="virus-report" aria-label="Hasil pemeriksaan">
          <p role="status">Risiko heuristik: <strong>{report.risk}</strong>{report.risk === 'Tidak dinilai' ? '' : ' · Skor ' + report.score}</p>
          <p>{report.subject}</p>
          <dl>{Object.entries(report.facts).map(([key, value]) =>
            <div key={key}><dt>{facts[key] ?? key}</dt><dd>{value || '—'}</dd></div>)}</dl>
          <details>
            <summary>Temuan</summary>
            <ul>{report.findings.map((check, i) => <li key={i}><strong>{check.name} · {levels[check.level]}</strong><span>{check.detail}</span></li>)}</ul>
          </details>
          <p>Hasil lokal bersifat indikatif. Reputasi dan status malware belum diverifikasi.</p>
          <button type="button" onClick={() => save(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), 'laporan-scan.json')}>Unduh laporan</button>
        </section>
      )}
    </Studio>
  );
}
