import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useEffect, useRef, useState } from 'react';
import { Studio } from '../shared/Local';
import './styles.css';

const missions = { perseverance: 'Perseverance', curiosity: 'Curiosity', ingenuity: 'Ingenuity', orbiter: 'Mars Reconnaissance Orbiter' };
type Mission = keyof typeof missions;
type GalleryItem = { nasaId: string; title: string; description: string; dateCreated: string; center: string;
  photographer: string; image: string; detailsUrl: string };

function isMission(value: string): value is Mission { return Object.hasOwn(missions, value); }
function official(raw: unknown, host: string): raw is string {
  if (typeof raw !== 'string') return false;
  try { const url = new URL(raw); return url.origin === 'https://' + host && !url.username && !url.password; }
  catch { return false; }
}
function validItem(value: unknown): value is GalleryItem {
  if (!value || typeof value !== 'object') return false;
  return 'nasaId' in value && typeof value.nasaId === 'string' &&
    'title' in value && typeof value.title === 'string' &&
    'description' in value && typeof value.description === 'string' &&
    'dateCreated' in value && typeof value.dateCreated === 'string' &&
    'center' in value && typeof value.center === 'string' &&
    'photographer' in value && typeof value.photographer === 'string' &&
    'image' in value && official(value.image, 'images-assets.nasa.gov') &&
    'detailsUrl' in value && official(value.detailsUrl, 'images.nasa.gov');
}

export default function SpaceExplorer() {
  const [mission, setMission] = useState<Mission>('perseverance');
  const [gallery, setGallery] = useState<{ items: GalleryItem[]; stale: boolean; total: number; page: number }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController>(null);
  useEffect(() => () => active.current?.abort(), []);

  function cancel() {
    active.current?.abort();
    active.current = null;
    setPending(false);
  }

  async function load(page: number) {
    cancel();
    const job = new AbortController();
    active.current = job;
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/tools/space-explorer/execute', {
        method: 'POST', credentials: 'same-origin', signal: job.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: 'mars', mission, page }),
      });
      if (!response.ok) throw Error(response.status === 429 ? 'Terlalu banyak permintaan. Coba lagi sebentar.' :
        response.status === 403 ? 'Akses Space Explorer tidak diizinkan.' : 'Arsip NASA belum dapat dimuat. Coba lagi.');
      const data: unknown = await response.json();
      if (!data || typeof data !== 'object' || !('items' in data) || !Array.isArray(data.items) ||
          !('total' in data) || typeof data.total !== 'number') throw Error('Respons arsip NASA tidak valid.');
      if (active.current === job) setGallery({ page, items: data.items.filter(validItem), total: data.total,
        stale: 'stale' in data && data.stale === true });
    } catch (failure) {
      if (!job.signal.aborted) setError(failure instanceof Error && failure.name === 'Error'
        ? failure.message : 'Arsip NASA belum dapat dimuat. Coba lagi.');
    } finally {
      if (active.current === job) cancel();
    }
  }

  return (
    <Studio title="Space Explorer">
      <form onSubmit={(event) => { event.preventDefault(); void load(1); }}>
        <label>Misi Mars
          <LunarSelect value={mission} onValueChange={selectedValue => {
            const value = selectedValue;
            if (isMission(value)) { cancel(); setMission(value); setGallery(undefined); setError(''); }
          }}>
            {Object.entries(missions).map(([value, name]) => <LunarOption key={value} value={value}>{name}</LunarOption>)}
          </LunarSelect>
        </label>
        {pending ? <button type="button" onClick={cancel}>Batalkan</button> : <button className="primary" type="submit">Buka arsip NASA</button>}
      </form>
      {error && <p role="alert">{error}</p>}
      {gallery && (
        <section aria-label="Arsip misi Mars" className="space-archive">
          <p role="status">{gallery.items.length} foto · Halaman {gallery.page} · NASA Image and Video Library
            {gallery.stale ? ' · Data tersimpan' : ''}</p>
          <div className="space-photos">
            {gallery.items.map((item) => (
              <article key={item.nasaId}>
                <img src={item.image} alt={item.title} loading="lazy" referrerPolicy="no-referrer" />
                <h3>{item.title}</h3>
                {(item.center || item.photographer || item.dateCreated) && <p>
                  {[item.center, item.photographer, item.dateCreated.slice(0, 10)].filter(Boolean).join(' · ')}
                </p>}
                {item.description && <details><summary>Keterangan foto</summary><p>{item.description}</p></details>}
                <a href={item.detailsUrl} target="_blank" rel="noopener noreferrer">Lihat di NASA</a>
              </article>
            ))}
          </div>
          <div className="pair">
            <button type="button" disabled={pending || gallery.page <= 1} onClick={() => void load(gallery.page - 1)}>Halaman sebelumnya</button>
            <button type="button" disabled={pending || gallery.page >= 10 || gallery.page * 24 >= gallery.total}
              onClick={() => void load(gallery.page + 1)}>Halaman berikutnya</button>
          </div>
        </section>
      )}
    </Studio>
  );
}
