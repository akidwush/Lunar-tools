import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { checkTool } from '../../public/catalog';
import { Studio, useUrl } from '../shared/Local';
import { ToolFileInput } from '../shared/tool-file-input';
import { usePuterAccount } from '../ai-image/runtime/usePuterAccount';
import { generateVideo, subscribeVideo, supportsVideo, videoBusy, videoMessage, type VideoPhase, type VideoResult as Result } from './engine';
import { MAX_PROMPT, models, SLOW_REQUEST_MS, validateReference, type Aspect, type Resolution, type VideoMode, type VideoModel } from './options';
import VideoResult from './VideoResult';
import './styles.css';

const messages: Record<VideoPhase, string> = {
  preparing: 'Memeriksa akses dan akun…',
  generating: 'Puter sedang membuat video…',
  reading: 'Mengambil video asli dari Puter…',
};

export default function AiVideo() {
  const [mode, setMode] = useState<VideoMode>('text');
  const [model, setModel] = useState<VideoModel>('wan');
  const [aspect, setAspect] = useState<Aspect>('9:16');
  const [resolution, setResolution] = useState<Resolution>('720p');
  const [seconds, setSeconds] = useState(5);
  const [prompt, setPrompt] = useState('');
  const [reference, setReference] = useState<File>();
  const [inspecting, setInspecting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [phase, setPhase] = useState<VideoPhase>();
  const [slow, setSlow] = useState(false);
  const [cleanup, setCleanup] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ value: Result; requested: number; model: string }>();
  const operation = useRef<AbortController>(null);
  const inspection = useRef(0);
  const preview = useRef<HTMLDivElement>(null);
  const busy = useSyncExternalStore(subscribeVideo, videoBusy, () => false);
  const referenceUrl = useUrl(reference);

  function resetConsent() {
    setConfirmed(false);
    setError('');
  }

  function resetAccount() {
    inspection.current += 1;
    setInspecting(false);
    setResult(undefined);
    setReference(undefined);
    setPrompt('');
    resetConsent();
  }

  const auth = usePuterAccount(resetAccount, () => !videoBusy());
  const connection = auth.connection;
  const account = connection.state === 'ready' ? connection.account : null;
  const available = connection.state === 'ready' && supportsVideo(connection.sdk);
  const connecting = connection.state === 'connecting';

  useEffect(() => () => {
    operation.current?.abort();
    inspection.current += 1;
  }, []);

  useEffect(() => {
    if (result) preview.current?.scrollIntoView({ block: 'nearest' });
  }, [result]);

  function changeMode(next: VideoMode) {
    setMode(next);
    if (next === 'text') {
      inspection.current += 1;
      setInspecting(false);
      setReference(undefined);
    }
    resetConsent();
  }

  async function pick(file: File) {
    const token = ++inspection.current;
    setInspecting(true);
    setReference(undefined);
    resetConsent();
    try {
      await validateReference(file);
      if (token === inspection.current) setReference(file);
    } catch (error) {
      if (token === inspection.current) setError(videoMessage(error));
    } finally {
      if (token === inspection.current) setInspecting(false);
    }
  }

  async function submit() {
    if (connection.state !== 'ready' || !available || !confirmed || !prompt.trim() || inspecting ||
        (mode === 'image' && !reference) || operation.current || videoBusy()) return;
    const controller = new AbortController();
    operation.current = controller;
    setResult(undefined);
    setSlow(false);
    setCleanup(false);
    resetConsent();
    let warning: ReturnType<typeof setTimeout> | undefined;
    try {
      const value = await generateVideo({ prompt, mode, model, aspect, resolution, seconds, reference }, {
        sdk: connection.sdk,
        accountId: connection.account.id,
        signal: controller.signal,
        authorize: signal => checkTool('ai-video', signal),
        phase: next => {
          if (controller.signal.aborted) return;
          clearTimeout(warning);
          setSlow(false);
          setPhase(next);
          if (next === 'generating') warning = setTimeout(() => setSlow(true), SLOW_REQUEST_MS);
        },
        warn: () => { if (!controller.signal.aborted) setCleanup(true); },
      });
      if (!controller.signal.aborted) {
        setResult({ value, requested: seconds, model: models[model].name });
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(videoMessage(error));
    } finally {
      clearTimeout(warning);
      if (operation.current === controller) {
        operation.current = null;
        if (!controller.signal.aborted) {
          setPhase(undefined);
          auth.refreshUsage();
        }
      }
    }
  }

  function cancelPreparation() {
    if (phase !== 'preparing') return;
    operation.current?.abort();
    setPhase(undefined);
  }

  const ready = available && !busy && !connecting && !inspecting && Boolean(prompt.trim()) &&
    confirmed && (mode === 'text' || Boolean(reference));
  return <Studio title="Lunar AI Video">
    <div className="lav-account" aria-label="Akun Puter">
      <div><strong>{account?.name ?? 'Akun Puter'}</strong>
        <small>{connection.state === 'loading-sdk' ? 'Memuat SDK Puter…' :
          connecting ? 'Membuka login…' :
          account?.remaining != null ? `Allowance bulanan tersisa ${account.remaining}%` :
          account ? 'Allowance bulanan belum tersedia' : 'Belum terhubung'}</small>
      </div>
      {connection.state === 'error' ? <button type="button" disabled={busy} onClick={auth.retryConnection}>Muat ulang Puter</button> :
        connection.state !== 'loading-sdk' && <button type="button" disabled={busy || connecting} onClick={auth.connect}>
          {account ? 'Ganti akun Puter' : 'Hubungkan Puter'}
        </button>}
    </div>
    {(auth.message || connection.state === 'error') &&
      <p role="alert">{auth.message || (connection.state === 'error' && connection.message)}</p>}
    {account && !available && <p role="alert">SDK Puter belum menyediakan generasi atau penyimpanan video di sesi ini.</p>}
    <div className="lav-layout" data-result={Boolean(result)}>
      <div className="lav-form">
        <fieldset disabled={busy || connecting}>
          <div className="pair" role="group" aria-label="Mode video">
            <button type="button" aria-pressed={mode === 'text'} onClick={() => changeMode('text')}>Teks ke video</button>
            <button type="button" aria-pressed={mode === 'image'} onClick={() => changeMode('image')}>Gambar ke video</button>
          </div>
          <label>Prompt<textarea rows={4} maxLength={MAX_PROMPT} value={prompt}
            onChange={event => { setPrompt(event.target.value); resetConsent(); }} /></label>
          {mode === 'image' && <>
            <label>Frame pertama · JPG, PNG, WebP · 5 MiB
              <ToolFileInput accept="image/jpeg,image/png,image/webp" onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void pick(file);
              }}/>
            </label>
            {inspecting && <p role="status">Memeriksa gambar…</p>}
            {reference && referenceUrl && <div className="lav-reference">
              <img src={referenceUrl} alt="Frame pertama" onError={() => {
                setReference(undefined);
                setConfirmed(false);
                setError('Gambar referensi tidak dapat ditampilkan. Pilih file lain.');
              }}/>
              <span>{reference.name}</span>
            </div>}
          </>}
          <div className="pair">
            <label>Model
              <LunarSelect value={model} onValueChange={selectedValue => {
                const next = selectedValue;
                if (next === 'wan' || next === 'veo' || next === 'veo-lite') {
                  setModel(next);
                  setSeconds(models[next].defaultSeconds);
                  resetConsent();
                }
              }}>
                {Object.entries(models).map(([key, entry]) => <LunarOption key={key} value={key}>{entry.name}</LunarOption>)}
              </LunarSelect>
            </label>
            <label>Durasi
              <LunarSelect value={seconds} onValueChange={selectedValue => { setSeconds(Number(selectedValue)); resetConsent(); }}>
                {models[model].durations.map(value => <LunarOption key={value} value={value}>{value} detik</LunarOption>)}
              </LunarSelect>
            </label>
          </div>
          {model === 'wan' ? <div className="pair">
            <label>Rasio
              <LunarSelect value={aspect} onValueChange={selectedValue => {
                setAspect(selectedValue === '16:9' ? '16:9' : '9:16'); resetConsent();
              }}>
                <LunarOption value="9:16">9:16 · Vertikal</LunarOption><LunarOption value="16:9">16:9 · Horizontal</LunarOption>
              </LunarSelect>
            </label>
            <label>Resolusi
              <LunarSelect value={resolution} onValueChange={selectedValue => {
                setResolution(selectedValue === '1080p' ? '1080p' : '720p'); resetConsent();
              }}>
                <LunarOption value="720p">720p</LunarOption><LunarOption value="1080p">1080p</LunarOption>
              </LunarSelect>
            </label>
          </div> : <p className="lav-meta">Rasio dan resolusi Veo mengikuti provider. Veo menghasilkan audio.</p>}
          <p className="lav-meta">
            Puter memakai allowance atau kredit akunmu. Biaya mengikuti model, resolusi, dan durasi. Saldo terbatas dapat memperpendek video.
            {' '}Prompt{mode === 'image' ? ' dan gambar' : ''} dikirim ke Puter. Hasil disimpan sementara di akunmu untuk diunduh.
          </p>
          <a className="tool-quiet lav-usage" href="https://puter.com/dashboard#usage" target="_blank" rel="noopener noreferrer">Cek penggunaan Puter</a>
          <label className="check">
            <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            Setuju menggunakan allowance atau kredit Puter untuk video ini
          </label>
          <button type="button" className="primary" disabled={!ready} onClick={() => void submit()}>Buat video</button>
        </fieldset>
        {busy && <div className="lav-status">
          <p role="status">{slow ? 'Puter belum mengirim hasil. Permintaan tetap berjalan.' :
            phase ? messages[phase] : 'Menunggu permintaan sebelumnya selesai.'}</p>
          {phase === 'preparing' ? <button type="button" onClick={cancelPreparation}>Batalkan persiapan</button> :
            phase === 'generating' && <p className="lav-meta">Setelah dikirim, job tidak bisa dibatalkan dari Lunar.</p>}
        </div>}
        {error && <p role="alert">{error}</p>}
        {cleanup && <p role="status">File sementara belum terhapus. Periksa file lunar-ai-video-temp di akun Puter.</p>}
      </div>
      <div ref={preview} className="lav-preview">
        {result && <VideoResult result={result.value} model={result.model} requested={result.requested}/>}
      </div>
    </div>
  </Studio>;
}
