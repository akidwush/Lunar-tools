import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useEffect, useRef, useState } from 'react';
import { Copy, save, Studio } from '../shared/Local';
import { ToolFileInput } from '../shared/tool-file-input';
import AnalysisPanel from './AnalysisPanel';
import { DocumentError, exportText, extractDocument, EXTRACTION_TIMEOUT, partLabel, type DocumentText } from './document';
import './styles.css';

export default function DocumentAi() {
  const [source, setSource] = useState<DocumentText>();
  const [current, setCurrent] = useState(1);
  const [analyze, setAnalyze] = useState(false);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ page: number; total: number }>();
  const [error, setError] = useState('');
  const operation = useRef<AbortController | null>(null);

  useEffect(() => () => {
    const previous = operation.current;
    operation.current = null;
    previous?.abort();
  }, []);

  async function open(file: File) {
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setSource(undefined);
    setAnalyze(false);
    setCurrent(1);
    setProgress(undefined);
    setError('');
    setReading(true);
    const timer = setTimeout(() => controller.abort(new DocumentError('Ekstraksi melewati batas waktu. Coba dokumen yang lebih kecil.')), EXTRACTION_TIMEOUT);
    try {
      const result = await extractDocument(file, controller.signal, (page, total) => {
        if (operation.current === controller) setProgress({ page, total });
      });
      if (operation.current === controller && !controller.signal.aborted) setSource(result);
    } catch (error) {
      if (operation.current !== controller) return;
      const reason = controller.signal.aborted ? controller.signal.reason : error;
      if (reason instanceof DocumentError) setError(reason.message);
      else if (!controller.signal.aborted) setError('Dokumen tidak dapat dibuka. Coba file lain.');
    } finally {
      clearTimeout(timer);
      if (operation.current === controller) {
        operation.current = null;
        setReading(false);
        setProgress(undefined);
      }
    }
  }

  const activePart = source?.parts[current - 1];

  return <Studio title="Document AI">
    <label>PDF · 12 MiB atau TXT UTF-8 · 192 KiB
      <ToolFileInput accept=".pdf,.txt,application/pdf,text/plain" disabled={reading}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void open(file);
        }}/>
    </label>
    {reading && <>
      <p role="status">{progress ? `Membaca halaman ${progress.page} / ${progress.total}…` : 'Membaca dokumen di perangkat…'}</p>
      <progress aria-label="Ekstraksi teks" max={progress?.total ?? 1} value={progress?.page} />
      <button type="button" onClick={() => operation.current?.abort()}>Batalkan ekstraksi</button>
    </>}
    {error && <p role="alert">{error}</p>}
    {source && activePart && <div className="doc-layout" data-analysis={analyze}>
      <section className="doc-local" aria-label="Teks lokal">
        <h3>Teks lokal</h3>
        <p className="doc-muted doc-name">{source.name} · {source.parts.length} {source.kind === 'pdf' ? 'halaman' : 'bagian'}</p>
        {source.parts.length > 1 && <label>{source.kind === 'pdf' ? 'Pratinjau halaman' : 'Pratinjau bagian'}
          <LunarSelect value={current} onValueChange={selectedValue => setCurrent(Number(selectedValue))}>
            {source.parts.map(part => <LunarOption key={part.id} value={part.id}>{partLabel(source.kind, part.id)}</LunarOption>)}
          </LunarSelect>
        </label>}
        <pre className="doc-text" aria-label="Teks terpilih">{activePart.text || 'Bagian ini tidak memiliki teks.'}</pre>
        <div className="pair">
          <Copy value={activePart.text} />
          <button type="button" onClick={() =>
            save(new Blob([exportText(source)], { type: 'text/plain;charset=utf-8' }), 'teks-dokumen.txt')}>Unduh semua teks</button>
        </div>
        <button type="button" aria-expanded={analyze} onClick={() => setAnalyze(value => !value)}>
          {analyze ? 'Tutup analisis AI' : 'Buka analisis AI'}
        </button>
      </section>
      {analyze && <AnalysisPanel source={source} current={current} />}
    </div>}
  </Studio>;
}
