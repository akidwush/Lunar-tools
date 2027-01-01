import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { checkTool } from '../../public/catalog';
import { extensions, validateOutput, type PreparedImage } from '../ai-image/core/image-files';
import { Copy, save, useUrl } from '../shared/Local';
import { presets } from './engine';
import {
  countPromptCharacters, MAX_PROMPT_SIDE, MIN_PROMPT_SIDE, PlaceholdrRetryError, PROMPT_CHARACTER_LIMIT,
  PROMPT_SEEDS, PROMPT_STYLES, requestPromptImage, type PromptOptions,
} from './prompt-api';

export const initialPrompt: PromptOptions = { prompt: '', width: 1024, height: 768, style: 'anime', seed: 1 };
const RETRY_KEY = 'lunar:placeholder-placeholdr-retry-at';

function readRetryAt() {
  try {
    const value = Number(sessionStorage.getItem(RETRY_KEY));
    return Number.isFinite(value) && value > Date.now() && value <= 8.64e15 ? value : 0;
  } catch {
    return 0;
  }
}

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
  const [retryAt, setRetryAt] = useState(readRetryAt);
  const active = useRef<AbortController | null>(null);
  const result = job.state === 'ready' ? job.result : undefined;
  const url = useUrl(result?.blob);
  const characters = countPromptCharacters(input.prompt);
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

  useEffect(() => {
    if (!retryAt) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function check() {
      const remaining = retryAt - Date.now();
      if (remaining <= 0) setRetryAt(0);
      else timer = setTimeout(check, Math.min(remaining, 2_147_483_647));
    }
    check();
    return () => clearTimeout(timer);
  }, [retryAt]);

  function rememberRetryAt(time: number) {
    setRetryAt(time);
    try {
      sessionStorage.setItem(RETRY_KEY, String(time));
    } catch {
      // The current workspace still observes the cooldown when storage is unavailable.
    }
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || access !== 'available' || retryAt > Date.now() || readRetryAt()) return;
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
        onPending: nextCheck => {
          if (signal.aborted) return;
          rememberRetryAt(nextCheck);
          setJob({ state: 'pending' });
        },
      });
      signal.throwIfAborted();
      const image = await validateOutput(output.blob);
      signal.throwIfAborted();
      if (image.mime !== output.blob.type) throw new Error('Format gambar dari Placeholdr tidak cocok.');
      setJob({ state: 'ready', result: { ...image, url: output.url } });
    } catch (error) {
      if (!signal.aborted) {
        if (error instanceof PlaceholdrRetryError) rememberRetryAt(error.retryAt);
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
    {access === 'disabled' && <p role="status">Prompt AI dinonaktifkan untuk situs ini.</p>}
    {access === 'error' && job.state !== 'error' && <p role="alert">Akses Prompt AI gagal diperiksa. Buka ulang tool.</p>}
    {job.state === 'sending' && <p role="status">Mengirim prompt ke Placeholdr…</p>}
    {job.state === 'pending' && <p role="status">Placeholdr sedang memproses gambar…</p>}
    {job.state === 'cancelled' && <p role="status">Penantian dihentikan. Placeholdr mungkin masih memproses.</p>}
    {job.state === 'error' && <p role="alert">{job.message}</p>}
    {!busy && retryAt > 0 && <p role="status">Coba lagi setelah {new Date(retryAt).toLocaleString('id-ID')}.</p>}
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
            <LunarSelect value={share} onValueChange={selectedValue => setShare(selectedValue)}>
              {[...(shareValues?.keys() ?? [])].map(format => <LunarOption key={format}>{format}</LunarOption>)}
            </LunarSelect>
          </label>
          <Copy value={shareValues?.get(share) ?? result.url} />
        </div>
        <a href={result.url} target="_blank" rel="noopener" referrerPolicy="origin"
          style={{ display: 'grid', placeItems: 'center', marginBlockStart: 8 }}>Buka sumber</a>
      </details>
    </>}
    <form onSubmit={generate} noValidate aria-busy={busy}>
      <fieldset disabled={busy || access !== 'available'}>
        <label>Prompt
          <textarea
            rows={4}
            value={input.prompt}
            maxLength={1024}
            aria-describedby="placeholder-prompt-count placeholder-prompt-provider"
            aria-invalid={characters > PROMPT_CHARACTER_LIMIT}
            onChange={event => update({ ...input, prompt: event.target.value })}
          />
        </label>
        <p id="placeholder-prompt-count">{characters} / {PROMPT_CHARACTER_LIMIT} karakter</p>
        <p id="placeholder-prompt-provider">Placeholdr menyimpan prompt dan gambar lewat URL publik. Jangan masukkan data pribadi atau rahasia.</p>
        <label>Ukuran
          <LunarSelect value={preset} onValueChange={selectedValue => {
            const next = presets.find(item => item.id === selectedValue);
            if (next) update({ ...input, width: next.width, height: next.height });
          }}>
            <LunarOption value="">Kustom</LunarOption>
            {presets.map(item => <LunarOption key={item.id} value={item.id}>{item.label}</LunarOption>)}
          </LunarSelect>
        </label>
        <div className="pair">
          <label>Lebar (px)
            <input type="number" inputMode="numeric" min={MIN_PROMPT_SIDE} max={MAX_PROMPT_SIDE} value={input.width || ''}
              onChange={event => update({ ...input, width: Number(event.target.value) })} />
          </label>
          <label>Tinggi (px)
            <input type="number" inputMode="numeric" min={MIN_PROMPT_SIDE} max={MAX_PROMPT_SIDE} value={input.height || ''}
              onChange={event => update({ ...input, height: Number(event.target.value) })} />
          </label>
          <label>Gaya
            <LunarSelect value={input.style} onValueChange={selectedValue => update({ ...input, style: selectedValue })}>
              {Object.entries(PROMPT_STYLES).map(([value, name]) => <LunarOption key={value} value={value}>{name}</LunarOption>)}
            </LunarSelect>
          </label>
          <label>Seed
            <LunarSelect value={input.seed} onValueChange={selectedValue => update({ ...input, seed: Number(selectedValue) })}>
              {PROMPT_SEEDS.map(seed => <LunarOption key={seed} value={seed}>{seed}</LunarOption>)}
            </LunarSelect>
          </label>
        </div>
        <button type="button" onClick={() => {
          const alternatives = PROMPT_SEEDS.filter(seed => seed !== input.seed);
          update({ ...input, seed: alternatives[Math.floor(Math.random() * alternatives.length)] });
        }}>Acak seed</button>
        <button className="primary" type="submit" disabled={characters === 0 || characters > PROMPT_CHARACTER_LIMIT || retryAt > 0}>
          Buat gambar AI
        </button>
      </fieldset>
      {busy && <button type="button" onClick={cancel}>Batalkan</button>}
    </form>
  </>;
}
