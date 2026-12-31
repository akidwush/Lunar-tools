import { useEffect, useRef, useState, type FormEvent } from 'react';
import { checkTool } from '../../public/catalog';
import { extensions, validateOutput, type PreparedImage } from '../ai-image/core/image-files';
import { Copy, save, useUrl } from '../shared/Local';
import { presets } from './engine';
import {
  countPromptWords, PLACEHOLDR_ORIGIN, PROMPT_SEEDS, PROMPT_STYLES, PROMPT_WORD_LIMIT, requestPromptImage,
  type PromptOptions,
} from './prompt-api';

export const initialPrompt: PromptOptions = { prompt: '', width: 1024, height: 768, style: 'anime', seed: 1 };
type Output = PreparedImage & { url: string };
type Job =
  | { state: 'idle' | 'sending' | 'pending' | 'cancelled' }
  | { state: 'error'; message: string }
  | { state: 'ready'; result: Output };

async function isAvailable(signal: AbortSignal) {
  const response: unknown = await checkTool('placeholder-studio', signal);
  return typeof response === 'object' && response !== null &&
    'allowed' in response && response.allowed === true &&
    'promptAvailable' in response && response.promptAvailable === true;
}

export default function PromptPanel({ input, update }: {
  input: PromptOptions;
  update: (input: PromptOptions) => void;
}) {
  const [access, setAccess] = useState<'checking' | 'available' | 'disabled' | 'error'>('checking');
  const [job, setJob] = useState<Job>({ state: 'idle' });
  const [share, setShare] = useState('URL');
  const active = useRef<AbortController | null>(null);
  const result = job.state === 'ready' ? job.result : undefined;
  const url = useUrl(result?.blob);
  const words = countPromptWords(input.prompt);
  const busy = job.state === 'sending' || job.state === 'pending';
  const preset = presets.find(item => item.width === input.width && item.height === input.height)?.id ?? '';

  useEffect(() => {
    const controller = new AbortController();
    void isAvailable(controller.signal).then(
      available => { if (!controller.signal.aborted) setAccess(available ? 'available' : 'disabled'); },
      () => { if (!controller.signal.aborted) setAccess('error'); },
    );
    return () => {
      controller.abort();
      active.current?.abort();
      active.current = null;
    };
  }, []);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || access !== 'available') return;
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    setJob({ state: 'sending' });
    try {
      const available = await isAvailable(signal).catch(() => false);
      signal.throwIfAborted();
      if (!available) {
        setAccess('error');
        throw new Error('Akses Prompt AI tidak tersedia. Buka ulang tool untuk memeriksa sesi.');
      }
      const output = await requestPromptImage(input, {
        signal,
        onPending: () => { if (!signal.aborted) setJob({ state: 'pending' }); },
      });
      signal.throwIfAborted();
      const image = await validateOutput(output.blob);
      signal.throwIfAborted();
      if (image.mime !== output.blob.type) throw new Error('Format gambar dari Placeholdr tidak cocok.');
      setJob({ state: 'ready', result: { ...image, url: output.url } });
    } catch (error) {
      if (!signal.aborted) {
        setJob({ state: 'error', message: error instanceof Error ? error.message : 'Gambar gagal dibuat.' });
      }
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  function cancel() {
    active.current?.abort();
    active.current = null;
    setJob({ state: 'cancelled' });
  }

  const shareValues = result && new Map([
    ['URL', result.url],
    ['HTML', '<img src="' + result.url.replaceAll('&', '&amp;') + '" alt="">'],
    ['Markdown', '![](' + result.url.replaceAll('(', '%28').replaceAll(')', '%29') + ')'],
    ['CSS', 'background-image: url(' + JSON.stringify(result.url) + ');'],
  ]);

  return <>
    {result && url && <img src={url} alt="Pratinjau placeholder AI" />}
    {access === 'checking' && <p role="status">Memeriksa akses Prompt AI…</p>}
    {access === 'disabled' && <p role="status">Prompt AI belum diaktifkan.</p>}
    {access === 'error' && job.state !== 'error' && <p role="alert">Akses Prompt AI gagal diperiksa. Buka ulang tool.</p>}
    {job.state === 'sending' && <p role="status">Mengirim prompt ke Placeholdr…</p>}
    {job.state === 'pending' && <p role="status">Placeholdr sedang memproses gambar…</p>}
    {job.state === 'cancelled' && <p role="status">Penantian dihentikan. Placeholdr mungkin masih memproses.</p>}
    {job.state === 'error' && <p role="alert">{job.message}</p>}
    {result && url && <>
      <p>{result.width} × {result.height} px · {extensions[result.mime].toUpperCase()}</p>
      <button className="primary" type="button" onClick={() =>
        save(result.blob, 'placeholder-ai-' + result.width + 'x' + result.height + '.' + extensions[result.mime])}>
        Unduh hasil AI
      </button>
      <details>
        <summary>Bagikan hasil</summary>
        <div className="pair">
          <label>Format salinan
            <select value={share} onChange={event => setShare(event.target.value)}>
              {[...(shareValues?.keys() ?? [])].map(format => <option key={format}>{format}</option>)}
            </select>
          </label>
          <Copy value={shareValues?.get(share) ?? result.url} />
        </div>
        <a href={result.url} target="_blank" rel="noopener noreferrer"
          style={{ display: 'grid', placeItems: 'center', marginBlockStart: 8 }}>Buka sumber</a>
      </details>
    </>}
    <form onSubmit={generate} noValidate aria-busy={busy}>
      <fieldset disabled={busy || access !== 'available'}>
        <label>Prompt
          <textarea
            rows={4}
            value={input.prompt}
            maxLength={8192}
            aria-describedby="placeholder-prompt-count placeholder-prompt-provider"
            aria-invalid={words > PROMPT_WORD_LIMIT}
            onChange={event => update({ ...input, prompt: event.target.value })}
          />
        </label>
        <p id="placeholder-prompt-count">{words} / {PROMPT_WORD_LIMIT.toLocaleString('id-ID')} kata</p>
        <label>Ukuran
          <select value={preset} onChange={event => {
            const next = presets.find(item => item.id === event.target.value);
            if (next) update({ ...input, width: next.width, height: next.height });
          }}>
            <option value="">Kustom</option>
            {presets.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <div className="pair">
          <label>Lebar (px)
            <input type="number" inputMode="numeric" min={128} max={2048} value={input.width || ''}
              onChange={event => update({ ...input, width: Number(event.target.value) })} />
          </label>
          <label>Tinggi (px)
            <input type="number" inputMode="numeric" min={128} max={2048} value={input.height || ''}
              onChange={event => update({ ...input, height: Number(event.target.value) })} />
          </label>
          <label>Gaya
            <select value={input.style} onChange={event => update({ ...input, style: event.target.value })}>
              {Object.entries(PROMPT_STYLES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
          <label>Seed
            <select value={input.seed} onChange={event => update({ ...input, seed: Number(event.target.value) })}>
              {PROMPT_SEEDS.map(seed => <option key={seed} value={seed}>{seed}</option>)}
            </select>
          </label>
        </div>
        <button type="button" onClick={() => {
          const alternatives = PROMPT_SEEDS.filter(seed => seed !== input.seed);
          update({ ...input, seed: alternatives[Math.floor(Math.random() * alternatives.length)] });
        }}>Acak seed</button>
        <p id="placeholder-prompt-provider">Prompt dikirim ke {new URL(PLACEHOLDR_ORIGIN).hostname} dan tercantum dalam URL hasil.</p>
        <button className="primary" type="submit" disabled={words === 0 || words > PROMPT_WORD_LIMIT}>
          Buat gambar AI
        </button>
      </fieldset>
      {busy && <button type="button" onClick={cancel}>Batalkan</button>}
    </form>
  </>;
}
