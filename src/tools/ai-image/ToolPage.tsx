import { LunarSelect, LunarOption } from '../../components/LunarSelect';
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
  | { state: 'success' | 'cancelled' }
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
    <button type="button" aria-label={`Hapus referensi ${index + 1}`} onClick={remove} disabled={disabled}><X size={18} aria-hidden="true"/></button>
  </li>;
}

function Select({ label, value, onChange, children, compact = false }: {
  label: string; value: string; onChange: (value: string) => void; children: React.ReactNode; compact?: boolean;
}) {
  return <label className="lai-select"><span className={compact ? 'sr-only' : undefined}>{label}</span>
    <LunarSelect aria-label={label} value={value} onValueChange={onChange}>{children}</LunarSelect>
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
  const generation = useRef<AbortController>(null);
  const lock = useRef(false);
  const refId = useRef(0);
  const file = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const focusEditorWhenReady = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const previewControl = useRef<HTMLButtonElement>(null);
  const generationPanel = useRef<HTMLElement>(null);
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

  useEffect(() => {
    if (resultUrl && window.matchMedia('(max-width: 820px)').matches) {
      generationPanel.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [resultUrl]);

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
    const scope = begin();
    if (!scope) return;
    const controller = new AbortController();
    generation.current = controller;
    const signal = AbortSignal.any([scope, controller.signal]);
    setCleanupWarning(false);
    try {
      const image = await generateImage(request, {
        sdk, accountId: account.id, catalog: pool.models, signal,
        authorize: token => checkTool('ai-image', token),
        phase: state => { if (!signal.aborted) setOperation({ state }); },
        warn: () => {
          if (!scope.aborted) setCleanupWarning(true);
          else console.warn('Lunar AI Image: pembersihan file Puter belum terkonfirmasi.');
        },
      });
      if (signal.aborted) return;
      setResult({ image, request });
      setOperation({ state: 'success' });
    } catch (error) { fail(error, signal); }
    finally {
      generation.current = null;
      finish(scope);
      if (!scope.aborted) auth.refreshUsage();
    }
  }

  function cancelGeneration() {
    if (!generation.current) return;
    generation.current.abort();
    setOperation({ state: 'cancelled' });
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
  const cancelled = operation.state === 'cancelled';
  const busyLabel = locked && operation.state !== 'ready' && operation.state !== 'error' &&
    operation.state !== 'success' && operation.state !== 'cancelled' ? phaseLabels[operation.state] : '';
  const error = operation.state === 'error' ? operation.message : '';
  const action = sameRequest ? 'Buat lagi' : mode === 'edit' ? 'Edit gambar' : 'Buat gambar';
  const reuseEdit = compatibleModels(pool.models, 'edit').length > 0;
  const reuseReference = compatibleModels(pool.models, 'reference').length > 0;

  return <section className="local-tool lunar-ai-image" aria-labelledby="lai-workspace-title">
    <h2 id="lai-workspace-title" className="sr-only">Lunar AI Image</h2>
    <div className="lai-workspace">
      <div className="lai-composer">
        <fieldset className="lai-form" disabled={locked || connecting} aria-label="Pengaturan permintaan">
          <div className="lai-prompt-heading">
            <label htmlFor="lai-prompt">{mode === 'edit' ? 'Instruksi edit' : 'Prompt'}</label>
            <Select compact label="Mode gambar" value={mode} onChange={value => {
              const next = modeList.find(key => key === value);
              if (next && next !== mode) changeMode(next);
            }}>
              {modeList.map(key => <LunarOption key={key} value={key}>{modes[key]}</LunarOption>)}
            </Select>
          </div>
          <textarea id="lai-prompt" ref={editor} value={prompt} maxLength={MAX_PROMPT} rows={5}
            aria-describedby="lai-counter" aria-invalid={countInvalid}
            onChange={event => setPrompt(event.target.value)}/>
          <div className="lai-prompt-tools">
            <div className="lai-actions">
              <button type="button" onClick={() => {
                const idea = ideas.find(item => !prompt.includes(item));
                if (idea) { setPrompt(idea); editor.current?.focus(); }
              }}>Pilih ide</button>
              <button type="button" disabled={!prompt && !style} onClick={() => {
                setPrompt(''); setStyle(''); editor.current?.focus();
              }}>Hapus prompt</button>
            </div>
            <small id="lai-counter" className="lai-counter">{finalPrompt.length} / {MAX_PROMPT}
              {countInvalid && <span> · Pendekkan prompt atau hapus gaya</span>}
            </small>
          </div>

          {mode !== 'generate' && <div className="lai-inputs" aria-label="Gambar referensi">
            <div className="lai-reference-label">
              <strong>Referensi</strong><small>{range.min === 1 ? '1 gambar' : `${range.min}–${range.max} gambar`} · maks. 15 MiB per gambar</small>
            </div>
            {!!references.length && <ol className="lai-references">{references.map((item, index) => <ReferencePreview key={item.id}
              image={item} index={index} remove={() => setReferences(values => values.filter(value => value.id !== item.id))} disabled={locked}/>)}</ol>}
            <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/avif,image/gif,image/heic,image/heif,.heic,.heif"
              multiple={mode === 'multi'} onChange={pick}/>
            <button className="lai-upload" data-dragging={dragging || undefined} type="button"
              disabled={mode === 'multi' && references.length >= range.max}
              onClick={() => file.current?.click()}
              onDragOver={event => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={event => { event.preventDefault(); setDragging(false); void addFiles(Array.from(event.dataTransfer.files)); }}>
              <ImagePlus size={18} aria-hidden="true"/>{mode !== 'multi' && references.length === 1 ? 'Ganti gambar' : 'Tambah gambar'}
            </button>
            {countMismatch && <p>Kurangi referensi hingga {range.max} gambar untuk model dan mode ini.</p>}
          </div>}

          <details className="lai-details">
            <summary>
              <span><strong>Pengaturan gambar</strong>
                <small>{model ? `${model.label} · ${selectedRatio}` : 'Tidak ada model kompatibel'}</small>
              </span>
              <ChevronDown size={18} aria-hidden="true"/>
            </summary>
            <div className="lai-settings">
              <Select label="Model" value={model?.id ?? ''} onChange={value => { setSelection(value); setQuality(''); }}>
                {!choices.length && <LunarOption value="">Tidak ada model kompatibel</LunarOption>}
                {choices.map(item => <LunarOption key={item.id} value={item.id}>{item.label}</LunarOption>)}
              </Select>
              {model && <>
                <Select label="Rasio" value={selectedRatio} onChange={value => {
                  const valid = model.ratios.find(item => item === value);
                  if (valid) setRatio(valid);
                }}>{model.ratios.map(item => <LunarOption key={item}>{item}</LunarOption>)}</Select>
                {model.qualities.length > 1 && <Select label={model.qualityOption === 'output_megapixels' ? 'Megapiksel' : 'Kualitas'}
                  value={selectedQuality ?? ''} onChange={setQuality}>
                  {model.qualities.map(item => <LunarOption key={item}>{item}</LunarOption>)}
                </Select>}
              </>}
              <Select label="Gaya" value={style} onChange={setStyle}>
                <LunarOption value="">Tanpa gaya</LunarOption>
                {styles.map(([label, suffix]) => <LunarOption key={label} value={suffix}>{label}</LunarOption>)}
              </Select>
            </div>
          </details>
          <small>{discovery?.live ? 'Model ditemukan di Puter' : account && !discovery ? 'Memeriksa model di Puter…' :
            'Katalog cadangan · ketersediaan belum diverifikasi'}</small>
        </fieldset>

        <div className="lai-account" aria-label="Akun Puter">
          <div><strong>{account ? account.name : 'Akun Puter'}</strong>
            <small>{connection.state === 'loading-sdk' ? 'Memuat SDK…' : connecting ? 'Membuka login…' :
              account ? account.remaining === null ? 'Allowance tidak tersedia' : `Allowance tersisa ${account.remaining}%` :
                'Belum terhubung'}</small>
          </div>
          {connection.state === 'error' ? <button type="button" onClick={auth.retryConnection}>Muat ulang Puter</button> :
            connection.state !== 'loading-sdk' && <button type="button" onClick={auth.connect} disabled={locked || connecting}>
              {account ? 'Ganti akun Puter' : 'Hubungkan Puter'}
            </button>}
        </div>
        {(auth.message || connection.state === 'error') && <p role="alert">{auth.message || (connection.state === 'error' && connection.message)}</p>}
        <small id="lai-puter-consent">Tindakan ini mengirim prompt dan referensi ke Puter. Penggunaan dapat memakai kuota atau saldo akun Puter.</small>
        {locked && generation.current && !cancelled
          ? <button type="button" className="lai-run" onClick={cancelGeneration}>Batalkan hasil</button>
          : <button className="primary lai-run" type="button" aria-describedby="lai-puter-consent"
              disabled={locked || connecting || !ready || !current || finalPrompt.length < 3 || countInvalid || countMismatch ||
                (mode !== 'generate' && references.length < range.min)}
              onClick={() => void run(current)}>{action}</button>}
        <div className="lai-live" role="status">
          {busyLabel || (cancelled
            ? locked ? 'Hasil dibatalkan. Puter mungkin masih memproses dan memakai kuota.' : 'Hasil dibatalkan.'
            : '')}
        </div>
        {error && <p role="alert">{error}</p>}
        {cleanupWarning && <p role="alert">File sementara mungkin masih tersimpan di Puter.</p>}
      </div>

      <section ref={generationPanel} className="lai-result" aria-label="Hasil gambar">
        {image && resultUrl ? <>
          <button ref={previewControl} className="lai-preview" type="button" onClick={() => dialog.current?.showModal()} aria-label="Buka pratinjau layar penuh">
            <img src={resultUrl} alt="Hasil Lunar AI Image"/><span><Expand size={18} aria-hidden="true"/></span>
          </button>
          <p className="lai-meta">{image.width} × {image.height} · {extensions[image.mime].toUpperCase()} · {image.model.label}</p>
          {image.recovered && <p role="status">Hasil memakai model pengganti {image.model.label}.</p>}
          <a className="primary lai-download" href={resultUrl} download={`lunar-ai-image.${extensions[image.mime]}`}><Download size={18} aria-hidden="true"/>Unduh</a>
          <details className="lai-details lai-reuse">
            <summary><strong>Tindakan hasil</strong><ChevronDown size={18} aria-hidden="true"/></summary>
            <div className="lai-actions">
              {canRegenerate && <button type="button" aria-describedby="lai-puter-consent" disabled={!ready || locked} onClick={() => void run(last)}>Buat lagi</button>}
              {reuseEdit && <button type="button" disabled={locked || connecting}
                onClick={() => void useResult('edit', false)}>Edit hasil</button>}
              {reuseReference && <>
                <button type="button" disabled={locked || connecting} onClick={() => void useResult('reference', false)}>Gunakan sebagai referensi</button>
                <button type="button" disabled={locked || connecting} onClick={() => void useResult('reference', true)}>Siapkan variasi</button>
              </>}
              <button type="button" onClick={copyPrompt}>Salin prompt</button>
            </div>
          </details>
          <div className="lai-live" role="status">{notice}</div>
          <dialog ref={dialog} className="lai-dialog" aria-label="Pratinjau layar penuh" onClose={() => previewControl.current?.focus()}
            onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
            <button type="button" autoFocus aria-label="Tutup pratinjau" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true"/></button>
            <img src={resultUrl} alt="Hasil Lunar AI Image dalam ukuran penuh"/>
          </dialog>
        </> : <p className="lai-empty">Belum ada hasil</p>}
      </section>
    </div>
  </section>;
}
