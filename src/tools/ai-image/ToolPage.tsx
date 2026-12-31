import { ChevronDown, Download, Expand, ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { checkTool } from '../../public/catalog';
import { generateImage, type GenerationPhase, type GenerationResult } from './core/generation-engine';
import type { GenerationRequest } from './core/generation-options';
import { checkReferenceBytes, extensions, prepareReference, type PreparedImage } from './core/image-files';
import { compatibleModels, defaultQuality, modes, preferred, referenceRange, type Mode, type Ratio } from './core/model-catalog';
import { discoverModels, fallbackCatalog, type Discovery } from './core/model-discovery';
import { ideas, MAX_PROMPT, styles, variationPrompt, withStyle } from './core/prompt-presets';
import { errorMessage, ImageToolError } from './core/provider-errors';
import { usePuterAccount } from './runtime/usePuterAccount';
import './styles.css';

type Reference = PreparedImage & { id: number; name: string };
type Operation =
  | { state: 'ready' }
  | { state: GenerationPhase }
  | { state: 'success' }
  | { state: 'error'; message: string };

const modeList = ['generate', 'edit', 'reference', 'multi'] as const;
const phaseLabels: Record<GenerationPhase, string> = {
  preparing: 'Menyiapkan permintaan…',
  generating: 'Puter sedang memproses gambar…',
  recovering: 'Rute ditolak. Mencoba satu model pengganti…',
  materializing: 'Mengambil gambar dari Puter…',
};

function useBlobUrl(blob?: Blob) {
  const [source, setSource] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setSource({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return source?.blob === blob ? source?.url : undefined;
}

function ReferencePreview({ image, index, remove, disabled }: {
  image: Reference; index: number; remove: () => void; disabled: boolean;
}) {
  const url = useBlobUrl(image.blob);
  return <li>
    <img src={url} alt={`Referensi ${index + 1}`}/>
    <span>{index + 1}. {image.name}</span>
    <button type="button" aria-label={`Hapus referensi ${index + 1}`} onClick={remove} disabled={disabled}><X size={18}/></button>
  </li>;
}

function Select({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: React.ReactNode;
}) {
  return <label className="lai-select">{label}
    <span><select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>{children}</select><ChevronDown size={16} aria-hidden="true"/></span>
  </label>;
}

export default function ToolPage() {
  const [mode, setMode] = useState<Mode>('generate');
  const [selection, setSelection] = useState('');
  const [ratio, setRatio] = useState<Ratio>('1:1');
  const [quality, setQuality] = useState('');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('');
  const [references, setReferences] = useState<Reference[]>([]);
  const [result, setResult] = useState<{ image: GenerationResult; request: GenerationRequest }>();
  const [operation, setOperation] = useState<Operation>({ state: 'ready' });
  const [notice, setNotice] = useState('');
  const [cleanupWarning, setCleanupWarning] = useState(false);
  const [locked, setLocked] = useState(false);
  const [discovered, setDiscovered] = useState<{ id: string; catalog: Discovery }>();
  const [dragging, setDragging] = useState(false);
  const lifecycle = useRef<AbortController>(null);
  const lock = useRef(false);
  const refId = useRef(0);
  const file = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const focusEditorWhenReady = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const previewControl = useRef<HTMLButtonElement>(null);
  const generationPanel = useRef<HTMLDivElement>(null);
  const resultUrl = useBlobUrl(result?.image.blob);

  function resetAccountData() {
    setReferences([]);
    setResult(undefined);
    setPrompt('');
    setStyle('');
    setOperation({ state: 'ready' });
    setNotice('');
    setDragging(false);
  }
  const auth = usePuterAccount(resetAccountData, () => !lock.current);
  const connection = auth.connection;
  const account = connection.state === 'ready' ? connection.account : null;
  const sdk = connection.state === 'ready' ? connection.sdk : null;
  const accountId = account?.id;
  const discovery = discovered?.id === accountId ? discovered?.catalog : undefined;
  const pool = discovery ?? fallbackCatalog;

  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!sdk || !accountId) return;
    let active = true;
    void discoverModels(sdk, accountId).then(catalog => {
      if (active) setDiscovered({ id: accountId, catalog });
    });
    return () => { active = false; };
  }, [sdk, accountId]);

  useEffect(() => {
    if (locked || !focusEditorWhenReady.current) return;
    focusEditorWhenReady.current = false;
    editor.current?.focus();
  }, [locked]);

  const choices = compatibleModels(pool.models, mode);
  const model = choices.find(item => item.id === selection) ?? preferred(choices);
  const selectedRatio = model?.ratios.includes(ratio) ? ratio : (model?.ratios[0] ?? '1:1');
  const selectedQuality = model && (model.qualities.includes(quality) ? quality : defaultQuality(model, mode));
  const range = referenceRange(mode, model);
  const finalPrompt = withStyle(prompt, style);
  const countInvalid = finalPrompt.length > MAX_PROMPT;
  const countMismatch = mode !== 'generate' && references.length > range.max;
  const current: GenerationRequest | null = model && selectedQuality ? {
    prompt: finalPrompt, model, mode, ratio: selectedRatio, quality: selectedQuality,
    references: mode === 'generate' ? [] : references.map(item => item.blob),
  } : null;
  const last = result?.request;
  const sameRequest = Boolean(current && last && current.model.id === last.model.id &&
    current.mode === last.mode && current.ratio === last.ratio && current.quality === last.quality &&
    current.prompt === last.prompt && current.references.length === last.references.length &&
    current.references.every((blob, index) => blob === last.references[index]));
  const canRegenerate = last && pool.models.some(item => item.id === last.model.id) && !sameRequest;
  const connecting = connection.state === 'connecting';

  function begin() {
    const signal = lifecycle.current?.signal;
    if (!signal || signal.aborted || lock.current || connecting) return null;
    lock.current = true;
    setLocked(true);
    setNotice('');
    setOperation({ state: 'preparing' });
    return signal;
  }

  function finish(signal: AbortSignal) {
    lock.current = false;
    if (!signal.aborted) setLocked(false);
  }

  function fail(error: unknown, signal: AbortSignal) {
    if (!signal.aborted) setOperation({ state: 'error', message: errorMessage(error) });
  }

  function changeMode(next: Mode) {
    setMode(next);
    setQuality('');
    setNotice('');
    setOperation({ state: 'ready' });
  }

  async function addFiles(files: readonly File[]) {
    if (!files.length || mode === 'generate') return;
    const signal = begin();
    if (!signal) return;
    try {
      const retained = mode === 'multi' ? references : [];
      if (retained.length + files.length > range.max) throw new ImageToolError(`Mode ini menerima maksimal ${range.max} gambar referensi.`);
      checkReferenceBytes([...retained.map(image => image.blob), ...files]);
      const prepared: Reference[] = [];
      for (const selected of files) {
        signal.throwIfAborted();
        const image = await prepareReference(selected);
        prepared.push({ ...image, id: ++refId.current, name: selected.name.slice(0, 100) });
      }
      checkReferenceBytes([...retained, ...prepared].map(item => item.blob));
      if (signal.aborted) return;
      setReferences([...retained, ...prepared]);
      setOperation({ state: 'ready' });
    } catch (error) { fail(error, signal); }
    finally { finish(signal); }
  }

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    void addFiles(files);
  }

  async function useResult(next: 'edit' | 'reference', variation: boolean) {
    if (!result) return;
    const signal = begin();
    if (!signal) return;
    try {
      const prepared = await prepareReference(result.image.blob);
      if (signal.aborted) return;
      setReferences([{ ...prepared, id: ++refId.current, name: 'Hasil Lunar AI Image' }]);
      changeMode(next);
      if (variation) { setPrompt(variationPrompt(result.image.prompt)); setStyle(''); }
      focusEditorWhenReady.current = true;
    } catch (error) { fail(error, signal); }
    finally { finish(signal); }
  }

  async function run(request: GenerationRequest | null) {
    if (!request || !sdk || !account) return;
    const signal = begin();
    if (!signal) return;
    setCleanupWarning(false);
    try {
      const image = await generateImage(request, {
        sdk, accountId: account.id, catalog: pool.models, signal,
        authorize: token => checkTool('ai-image', token),
        phase: state => { if (!signal.aborted) setOperation({ state }); },
        warn: () => {
          if (!signal.aborted) setCleanupWarning(true);
          else console.warn('Lunar AI Image: pembersihan file Puter belum terkonfirmasi.');
        },
      });
      if (signal.aborted) return;
      setResult({ image, request });
      setOperation({ state: 'success' });
      generationPanel.current?.scrollIntoView({ block: 'nearest' });
    } catch (error) { fail(error, signal); }
    finally {
      finish(signal);
      if (!signal.aborted) auth.refreshUsage();
    }
  }

  function copyPrompt() {
    if (!result) return;
    void (async () => {
      try { await navigator.clipboard.writeText(result.image.prompt); setNotice('Prompt disalin.'); }
      catch { setNotice('Browser tidak dapat menyalin prompt.'); }
    })();
  }

  const image = result?.image;
  const ready = connection.state === 'ready' && !!discovery;
  const busyLabel = locked && operation.state !== 'ready' && operation.state !== 'error' && operation.state !== 'success'
    ? phaseLabels[operation.state] : '';
  const error = operation.state === 'error' ? operation.message : '';

  return <section className="local-tool lunar-ai-image">
    <h2 className="sr-only">Lunar AI Image</h2>
    <div className="lai-account" aria-label="Akun Puter">
      <div><strong>{account ? account.name : 'Akun Puter'}</strong>
        <small>{connection.state === 'loading-sdk' ? 'Memuat SDK…' : connecting ? 'Membuka login…' :
          account ? account.remaining === null ? 'Allowance tidak tersedia' : `Allowance tersisa ${account.remaining}%` :
            'Belum terhubung · memakai allowance Puter'}</small>
      </div>
      {connection.state === 'error' ? <button type="button" onClick={auth.retryConnection}>Muat ulang Puter</button> :
        connection.state !== 'loading-sdk' && <button type="button" onClick={auth.connect} disabled={locked || connecting}>
          {account ? 'Ganti akun Puter' : 'Hubungkan Puter'}
        </button>}
    </div>
    {(auth.message || connection.state === 'error') && <p role="alert">{auth.message || (connection.state === 'error' && connection.message)}</p>}
    <div className="lai-modes" role="group" aria-label="Mode gambar">
      {modeList.map(key => <button key={key} type="button" disabled={locked || connecting}
        aria-pressed={key === mode} onClick={() => { if (key !== mode) changeMode(key); }}>{modes[key]}</button>)}
    </div>
    <div className="lai-workspace">
      <div ref={generationPanel} className="lai-result" aria-label="Hasil gambar">
        {image && resultUrl ? <>
          <button ref={previewControl} className="lai-preview" type="button" onClick={() => dialog.current?.showModal()} aria-label="Buka pratinjau layar penuh">
            <img src={resultUrl} alt="Hasil Lunar AI Image"/><span><Expand size={18} aria-hidden="true"/></span>
          </button>
          <p className="lai-meta">{image.width} × {image.height} · {extensions[image.mime].toUpperCase()} · {image.model.label}</p>
          {image.recovered && <p role="status">Hasil memakai model pengganti {image.model.label}.</p>}
          <div className="lai-actions">
            <a className="lai-primary" href={resultUrl} download={`lunar-ai-image.${extensions[image.mime]}`}><Download size={18} aria-hidden="true"/>Unduh</a>
            {canRegenerate && <button type="button" disabled={!ready || locked} onClick={() => void run(last)}>Buat lagi</button>}
            {compatibleModels(pool.models, 'edit').length > 0 && <button type="button" disabled={locked || connecting}
              onClick={() => void useResult('edit', false)}>Edit hasil</button>}
            {compatibleModels(pool.models, 'reference').length > 0 && <>
              <button type="button" disabled={locked || connecting} onClick={() => void useResult('reference', false)}>Gunakan sebagai referensi</button>
              <button type="button" disabled={locked || connecting} onClick={() => void useResult('reference', true)}>Siapkan variasi</button>
            </>}
            <button type="button" onClick={copyPrompt}>Salin prompt</button>
          </div>
          <dialog ref={dialog} className="lai-dialog" aria-label="Pratinjau layar penuh" onClose={() => previewControl.current?.focus()}
            onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
            <button type="button" autoFocus aria-label="Tutup pratinjau" onClick={() => dialog.current?.close()}><X size={20}/></button>
            <img src={resultUrl} alt="Hasil Lunar AI Image dalam ukuran penuh"/>
          </dialog>
        </> : <p className="lai-empty">Belum ada hasil</p>}
        <div className="lai-status" aria-live="polite">{busyLabel || notice}</div>
      </div>

      <fieldset className="lai-form" disabled={locked || connecting}>
        {mode !== 'generate' && <div className="lai-inputs">
          <div className="lai-heading"><strong>Referensi</strong><small>{range.min === 1 ? '1 gambar' : `${range.min}–${range.max} gambar`} · maks. 15 MiB per gambar</small></div>
          <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/avif,image/gif,image/heic,image/heif,.heic,.heif"
            multiple={mode === 'multi'} onChange={pick}/>
          <button className="lai-upload" data-dragging={dragging || undefined} type="button"
            disabled={mode === 'multi' && references.length >= range.max}
            onClick={() => file.current?.click()}
            onDragOver={event => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => { event.preventDefault(); setDragging(false); void addFiles(Array.from(event.dataTransfer.files)); }}>
            <ImagePlus size={19} aria-hidden="true"/>{mode !== 'multi' && references.length === 1 ? 'Ganti gambar' : 'Tambah gambar'}
          </button>
          {!!references.length && <ol className="lai-references">{references.map((item, index) => <ReferencePreview key={item.id}
            image={item} index={index} remove={() => setReferences(values => values.filter(value => value.id !== item.id))} disabled={locked}/>)}</ol>}
          {countMismatch && <p>Kurangi referensi hingga {range.max} gambar untuk model dan mode ini.</p>}
        </div>}

        <div className="lai-heading">
          <label htmlFor="lai-prompt">{mode === 'edit' ? 'Instruksi edit' : 'Prompt'}</label>
          <div className="lai-actions">
            <button type="button" onClick={() => {
              const idea = ideas.find(item => !prompt.includes(item));
              if (idea) { setPrompt(idea); editor.current?.focus(); }
            }}>Pilih ide</button>
            <button type="button" disabled={!prompt && !style} onClick={() => { setPrompt(''); setStyle(''); editor.current?.focus(); }}>Hapus prompt</button>
          </div>
        </div>
        <textarea id="lai-prompt" ref={editor} value={prompt} maxLength={MAX_PROMPT} rows={4}
          aria-describedby="lai-counter" aria-invalid={countInvalid}
          onChange={event => setPrompt(event.target.value)}/>
        <small id="lai-counter" className="lai-counter">{finalPrompt.length} / {MAX_PROMPT}{countInvalid ? ' · Pendekkan prompt atau hapus gaya' : ''}</small>
        <Select label="Gaya" value={style} onChange={setStyle}>
          <option value="">Tanpa gaya</option>
          {styles.map(([label, suffix]) => <option key={label} value={suffix}>{label}</option>)}
        </Select>

        <div className="lai-settings">
          <Select label="Model" value={model?.id ?? ''} onChange={value => { setSelection(value); setQuality(''); }}>
            {!choices.length && <option value="">Tidak ada model kompatibel</option>}
            {choices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </Select>
          {model && <>
            <Select label="Rasio" value={selectedRatio} onChange={value => {
              const valid = model.ratios.find(item => item === value);
              if (valid) setRatio(valid);
            }}>{model.ratios.map(item => <option key={item}>{item}</option>)}</Select>
            <Select label={model.qualityOption === 'output_megapixels' ? 'Megapiksel' : 'Kualitas'}
              value={selectedQuality ?? ''} onChange={setQuality}>
              {model.qualities.map(item => <option key={item}>{item}</option>)}
            </Select>
          </>}
        </div>
        <small>{discovery?.live ? 'Model ditemukan di Puter' : account && !discovery ? 'Memeriksa model di Puter…' :
          'Katalog cadangan · ketersediaan belum diverifikasi'}</small>
        <button className="lai-primary lai-run" type="button"
          disabled={!ready || !current || finalPrompt.length < 3 || countInvalid || countMismatch ||
            (mode !== 'generate' && references.length < range.min)}
          onClick={() => void run(current)}>
          {sameRequest ? 'Buat lagi' : mode === 'edit' ? 'Edit gambar' : 'Buat gambar'}
        </button>
        <small>Prompt dan gambar diproses oleh Puter. Penggunaan mengikuti allowance akun Puter.</small>
      </fieldset>
    </div>
    {error && <p role="alert">{error}</p>}
    {cleanupWarning && <p role="alert">File sementara mungkin masih tersimpan di Puter.</p>}
  </section>;
}
