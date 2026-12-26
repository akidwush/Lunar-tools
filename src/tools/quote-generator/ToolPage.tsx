import { useRef, useState } from 'react';
import { Studio, save } from '../shared/Local';
import { drawQuote, QUOTE_HEIGHT, QUOTE_WIDTH } from './engine';
import { MAX_AUTHOR, MAX_QUOTE } from './layout';
import './styles.css';

export default function QuoteGenerator() {
  const [quote, setQuote] = useState('');
  const [author, setAuthor] = useState('');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  function updateQuote(value: string) {
    setQuote(value);
    setReady(false);
    setError('');
  }

  function highlight() {
    const field = input.current;
    if (!field) return;
    const { selectionStart, selectionEnd } = field;
    const selected = quote.slice(selectionStart, selectionEnd);
    if (!selected.trim() || /[\n\[\]]/.test(selected) || quote.length + 2 > MAX_QUOTE) {
      setError('Pilih teks dalam satu baris untuk disorot.');
      field.focus();
      return;
    }
    updateQuote(quote.slice(0, selectionStart) + '[' + selected + ']' + quote.slice(selectionEnd));
    field.focus();
    requestAnimationFrame(() => field.setSelectionRange(selectionStart + 1, selectionEnd + 1));
  }

  function draw() {
    if (!canvas.current) return;
    try {
      drawQuote(canvas.current, quote, author);
      setError('');
      setReady(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Gagal membuat gambar kutipan.');
      setReady(false);
    }
  }

  return (
    <Studio title="Quote Generator">
      <canvas className="quote-preview" hidden={!ready} ref={canvas} width={QUOTE_WIDTH} height={QUOTE_HEIGHT}
        aria-label="Pratinjau gambar kutipan" />
      <label>Kutipan
        <textarea ref={input} rows={4} maxLength={MAX_QUOTE} value={quote} onChange={(event) => updateQuote(event.target.value)} />
      </label>
      <button type="button" disabled={!quote.trim()} onClick={highlight}>Sorot pilihan</button>
      <label>Penulis atau sumber
        <input maxLength={MAX_AUTHOR} value={author} onChange={(event) => {
          setAuthor(event.target.value);
          setReady(false);
          setError('');
        }} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={!quote.trim()} onClick={draw}>Buat gambar</button>
      {ready && <button onClick={() => canvas.current?.toBlob((blob) => {
        if (blob?.type === 'image/jpeg') save(blob, 'kutipan-lunar.jpg');
        else setError('Gagal membuat JPG.');
      }, 'image/jpeg', 0.94)}>Unduh JPG</button>}
    </Studio>
  );
}
