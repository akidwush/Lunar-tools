import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useUrl } from '../shared/Local';
import { ToolFileInput } from '../shared/tool-file-input';
import { identity } from '../ai-image/runtime/puter-auth';
import { usePuterAccount } from '../ai-image/runtime/usePuterAccount';
import { errorMessage } from '../ai-image/core/provider-errors';
import { assistBusy, assistFields, emptyFieldSuggestions, requestBlueprint, watchAssistBusy } from './blueprint-assist';
import { inlineAssistReference, prepareAssistReference } from './assist-reference';
import type { Blueprint, Profile } from './engine';
import './assist.css';

const WAIT_MS = 45_000;
type Job = { controller: AbortController; timer: ReturnType<typeof setTimeout> };

function help(error: unknown) {
  const code = error instanceof Error ? error.message : '';
  if (code === 'BLUEPRINT_INVALID') return 'Puter tidak mengembalikan blueprint yang valid. Kolom Anda tidak diubah.';
  if (code === 'BLUEPRINT_BUSY') return 'Tunggu sampai permintaan Puter sebelumnya selesai.';
  if (code === 'BLUEPRINT_AUTH_REQUIRED') return 'Hubungkan kembali akun Puter untuk melanjutkan.';
  if (code === 'BLUEPRINT_IMAGE') return 'Gambar referensi tidak dapat disiapkan.';
  return errorMessage(error);
}

export default function BlueprintAssistant({ blueprint, profile, onApply }: {
  blueprint: Blueprint; profile: Profile; onApply: (draft: Blueprint) => void;
}) {
  const [reference, setReference] = useState<{ blob: Blob; name: string }>();
  const [reading, setReading] = useState(false);
  const [picker, setPicker] = useState(0);
  const [consent, setConsent] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [draft, setDraft] = useState<Blueprint>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const active = useRef<Job | null>(null);
  const selection = useRef(0);
  const busy = useSyncExternalStore(watchAssistBusy, assistBusy, () => false);
  const preview = useUrl(reference?.blob);
  const { connection, message, connect, retryConnection } = usePuterAccount(() => {
    cancel();
    setDraft(undefined);
    setConsent(false);
  }, () => !active.current && !assistBusy());

  function stop() {
    const job = active.current;
    active.current = null;
    if (job) {
      clearTimeout(job.timer);
      job.controller.abort();
    }
  }

  function cancel() {
    stop();
    setWaiting(false);
  }

  useEffect(() => () => {
    selection.current += 1;
    stop();
  }, []);

  async function choose(file: File) {
    const token = ++selection.current;
    setReading(true);
    setReference(undefined);
    setDraft(undefined);
    setNotice('');
    setError('');
    try {
      const blob = await prepareAssistReference(file);
      if (token === selection.current) setReference({ blob, name: file.name });
    } catch (error) {
      if (token === selection.current) {
        setPicker(n => n + 1);
        setError(error instanceof Error ? error.message : 'Gambar referensi tidak dapat dibaca.');
      }
    } finally {
      if (token === selection.current) setReading(false);
    }
  }

  async function suggest() {
    const subject = blueprint.subject?.trim() ?? '';
    if (!consent || connection.state !== 'ready' || active.current || assistBusy() || reading || (!subject && !reference)) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const job = { controller, timer: setTimeout(() => {
      if (active.current?.controller === controller) {
        cancel();
        setError('Tampilan hasil melewati batas waktu. Periksa penggunaan akun Puter sebelum mencoba lagi.');
      }
    }, WAIT_MS) };
    active.current = job;
    setWaiting(true);
    setNotice('');
    setError('');
    setDraft(undefined);
    try {
      const data = reference ? await inlineAssistReference(reference.blob) : undefined;
      signal.throwIfAborted();
      const currentAccount = await identity(connection.sdk);
      signal.throwIfAborted();
      if (currentAccount?.id !== connection.account.id) throw Error('BLUEPRINT_AUTH_REQUIRED');
      const suggestion = await requestBlueprint(connection.sdk, { subject, profile, reference: data, signal });
      if (active.current === job) setDraft(suggestion);
    } catch (error) {
      if (active.current === job) setError(help(error));
    } finally {
      if (active.current === job) cancel();
    }
  }

  const ready = connection.state === 'ready';
  const suggestions = draft && emptyFieldSuggestions(blueprint, draft, profile);
  const available = suggestions && assistFields(profile).filter(([key]) => !!suggestions[key]);

  return <section className="prompt-assist" aria-label="Bantuan AI">
    <label>Gambar referensi (opsional)
      <ToolFileInput key={picker} accept="image/jpeg,image/png,image/webp" disabled={waiting || reading}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          if (file) void choose(file);
        }} />
    </label>
    {reading && <p role="status">Memeriksa gambar…</p>}
    {reference && <>
      {preview && <img src={preview} alt="Gambar referensi yang akan dikirim" />}
      <button type="button" disabled={waiting} onClick={() => {
        setReference(undefined); setDraft(undefined); setPicker(n => n + 1); setNotice(''); setError('');
      }}>Hapus referensi</button>
    </>}
    <p id="prompt-ai-disclosure">Subjek, profil, dan gambar yang dipilih akan dikirim ke Puter. Permintaan dapat memakai kuota atau saldo akun Puter Anda.</p>
    {connection.state === 'loading-sdk' && <p role="status">Memuat Puter…</p>}
    {connection.state === 'error' && <>
      <p role="alert">{connection.message}</p>
      <button type="button" onClick={retryConnection}>Muat ulang Puter</button>
    </>}
    {(connection.state === 'disconnected' || connection.state === 'connecting') && <button type="button"
      disabled={connection.state === 'connecting' || busy} onClick={connect}>
      {connection.state === 'connecting' ? 'Menunggu login Puter…' : 'Hubungkan akun Puter'}
    </button>}
    {message && <p role="alert">{message}</p>}
    {ready && <>
      <p>Akun Puter · {connection.account.name}</p>
      <label className="check">
        <input type="checkbox" checked={consent} disabled={waiting} aria-describedby="prompt-ai-disclosure"
          onChange={event => setConsent(event.target.checked)} />
        Saya setuju mengirim masukan ke Puter
      </label>
      {waiting ? <button type="button" onClick={() => {
        cancel();
        setNotice('Hasil dibatalkan. Permintaan yang sudah dikirim bisa tetap memakai kuota.');
      }}>Batalkan hasil</button> :
        <button type="button" disabled={busy || reading || !consent || (!blueprint.subject?.trim() && !reference)}
          onClick={() => void suggest()}>Minta usulan blueprint</button>}
    </>}
    {waiting && <p role="status">Menunggu blueprint dari Puter…</p>}
    {busy && !waiting && <p role="status">Puter masih menyelesaikan permintaan sebelumnya.</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {available && suggestions && (available.length ? <>
      <dl aria-label="Usulan blueprint">
        {available.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{suggestions[key]}</dd></div>)}
      </dl>
      <button type="button" onClick={() => {
        onApply(suggestions);
        setDraft(undefined);
        setNotice('Usulan dimasukkan ke kolom kosong.');
      }}>Isi kolom kosong</button>
    </> : <p role="status">Kolom yang diusulkan sudah terisi.</p>)}
  </section>;
}
