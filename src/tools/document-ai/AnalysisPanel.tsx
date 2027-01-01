import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useEffect, useRef, useState } from 'react';
import { checkTool } from '../../public/catalog';
import { usePuterAccount } from '../ai-image/runtime/usePuterAccount';
import { Copy, save } from '../shared/Local';
import { analyzeDocument, analysisError, analysisText, ANALYSIS_TIMEOUT, supportsChat, type AnalysisMode, type AnalysisResult } from './analysis';
import { DocumentError, MAX_QUESTION, partLabel, selectedParts, type DocumentText } from './document';

export default function AnalysisPanel({ source, current }: { source: DocumentText; current: number }) {
  const [first, setFirst] = useState(current);
  const [last, setLast] = useState(current);
  const [mode, setMode] = useState<AnalysisMode>('summary');
  const [question, setQuestion] = useState('');
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<'checking' | 'sending' | 'stopping'>();
  const [error, setError] = useState('');
  const [result, setResult] = useState<AnalysisResult>();
  const operation = useRef<AbortController | null>(null);
  const section = source.kind === 'pdf' ? 'Halaman' : 'Bagian';
  const scope = selectedParts(source, first, last);

  function reset() {
    setConsent(false);
    setError('');
    setResult(undefined);
  }

  const auth = usePuterAccount(reset, () => !operation.current);
  const connection = auth.connection;
  const account = connection.state === 'ready' ? connection.account : null;
  const available = connection.state === 'ready' && supportsChat(connection.sdk);
  const busy = !!phase;

  useEffect(() => () => {
    const previous = operation.current;
    operation.current = null;
    previous?.abort();
  }, []);

  function stop(reason: DocumentError) {
    if (!operation.current) return;
    setPhase('stopping');
    operation.current.abort(reason);
  }

  async function run() {
    if (connection.state !== 'ready' || !available || operation.current || !consent || scope.error ||
        (mode === 'question' && !question.trim())) return;
    const controller = new AbortController();
    operation.current = controller;
    setPhase('checking');
    reset();
    const timer = setTimeout(() => {
      if (operation.current === controller) stop(new DocumentError('Analisis melewati batas waktu. Periksa penggunaan Puter sebelum mengirim ulang.'));
    }, ANALYSIS_TIMEOUT);
    try {
      const answer = await analyzeDocument({ mode, question, kind: source.kind, parts: scope.parts }, {
        sdk: connection.sdk,
        accountId: connection.account.id,
        signal: controller.signal,
        authorize: signal => checkTool('document-ai', signal),
        submitting: () => { if (operation.current === controller) setPhase('sending'); },
      });
      if (operation.current === controller && !controller.signal.aborted) setResult(answer);
    } catch (error) {
      if (operation.current === controller) {
        setError(analysisError(controller.signal.aborted ? controller.signal.reason : error));
      }
    } finally {
      clearTimeout(timer);
      if (operation.current === controller) {
        operation.current = null;
        setPhase(undefined);
        auth.refreshUsage();
      }
    }
  }

  return <section className="doc-analysis" aria-label="Analisis dengan Puter">
    <h3>Analisis dengan Puter</h3>
    <div className="doc-account">
      <div><strong>{account?.name ?? 'Akun Puter'}</strong>
        <small>{connection.state === 'loading-sdk' ? 'Memuat SDK Puter…' :
          connection.state === 'connecting' ? 'Membuka login…' :
          account?.remaining != null ? `Allowance bulanan tersisa ${account.remaining}%` :
          account ? 'Allowance bulanan belum tersedia' : 'Belum terhubung'}</small>
      </div>
      {connection.state === 'error' ? <button type="button" disabled={busy} onClick={auth.retryConnection}>Muat ulang Puter</button> :
        connection.state !== 'loading-sdk' && <button type="button" disabled={busy || connection.state === 'connecting'} onClick={auth.connect}>
          {account ? 'Ganti akun Puter' : 'Hubungkan Puter'}
        </button>}
    </div>
    {(auth.message || connection.state === 'error') &&
      <p role="alert">{auth.message || (connection.state === 'error' && connection.message)}</p>}
    {account && !available && <p role="alert">SDK Puter belum menyediakan chat di sesi ini.</p>}
    <fieldset disabled={busy || connection.state === 'connecting'}>
      <div className="pair" role="group" aria-label="Jenis analisis">
        <button type="button" aria-pressed={mode === 'summary'} onClick={() => { setMode('summary'); reset(); }}>Ringkas</button>
        <button type="button" aria-pressed={mode === 'question'} onClick={() => { setMode('question'); reset(); }}>Tanya jawab</button>
      </div>
      {source.parts.length > 1 && <div className="pair">
        <label>{section} awal
          <LunarSelect value={first} onValueChange={selectedValue => { setFirst(Number(selectedValue)); reset(); }}>
            {source.parts.map(part => <LunarOption value={part.id} key={part.id}>{part.id}</LunarOption>)}
          </LunarSelect>
        </label>
        <label>{section} akhir
          <LunarSelect value={last} onValueChange={selectedValue => { setLast(Number(selectedValue)); reset(); }}>
            {source.parts.map(part => <LunarOption value={part.id} key={part.id}>{part.id}</LunarOption>)}
          </LunarSelect>
        </label>
      </div>}
      {mode === 'question' && <label>Pertanyaan
        <textarea rows={3} maxLength={MAX_QUESTION} value={question} onChange={event => { setQuestion(event.target.value); reset(); }}/>
      </label>}
      {scope.error ? <p role="status">{scope.error}</p> : <details className="doc-review">
        <summary>Tinjau teks yang dikirim · {scope.characters.toLocaleString('id-ID')} karakter</summary>
        {scope.parts.map(part => <section key={part.id}>
          <h4>{partLabel(source.kind, part.id)}</h4>
          <pre className="doc-text">{part.text}</pre>
        </section>)}
      </details>}
      <p className="doc-muted">Puter menerima teks terpilih{mode === 'question' ? ' dan pertanyaan' : ''}. Permintaan memakai allowance atau kredit akunmu.</p>
      <label className="check">
        <input type="checkbox" checked={consent} disabled={!!scope.error} onChange={event => setConsent(event.target.checked)} />
        Setuju mengirim teks terpilih dan menggunakan allowance atau kredit Puter
      </label>
      <button type="button" className="primary" disabled={!available || !consent || !!scope.error ||
        (mode === 'question' && !question.trim())} onClick={() => void run()}>
        {mode === 'summary' ? 'Buat ringkasan' : 'Kirim pertanyaan'}
      </button>
    </fieldset>
    {phase && <>
      <p role="status">{phase === 'checking' ? 'Memeriksa akses dan akun…' :
        phase === 'sending' ? 'Menunggu jawaban Puter…' : 'Membatalkan permintaan…'}</p>
      {phase !== 'stopping' && <button type="button" onClick={() => stop(new DocumentError(
        phase === 'checking' ? 'Persiapan dibatalkan.' : 'Penantian dibatalkan. Permintaan yang sudah dikirim dapat memakai kredit.',
      ))}>Batalkan</button>}
    </>}
    {error && <p role="alert">{error}</p>}
    {result && <section className="doc-analysis-result" aria-label="Hasil analisis">
      <h4>{mode === 'summary' ? 'Ringkasan AI' : 'Jawaban AI'}</h4>
      <div className="doc-text">{result.answer}</div>
      {result.citations.length > 0 ? <div>
        <h4>Kutipan dari dokumen</h4>
        {result.citations.map((citation, index) => <figure className="doc-citation" key={index}>
          <figcaption>{partLabel(source.kind, citation.part)}</figcaption>
          <blockquote>{citation.quote}</blockquote>
        </figure>)}
        {result.discarded > 0 && <p className="doc-muted">Kutipan yang tidak cocok dengan teks disisihkan.</p>}
      </div> : <p className="doc-muted">Jawaban ini belum memiliki kutipan yang cocok dengan teks terpilih.</p>}
      <div className="pair">
        <Copy value={analysisText(result, source.kind)} />
        <button type="button" onClick={() =>
          save(new Blob([analysisText(result, source.kind)], { type: 'text/plain;charset=utf-8' }), 'analisis-dokumen.txt')}>
          Unduh analisis
        </button>
      </div>
    </section>}
  </section>;
}
