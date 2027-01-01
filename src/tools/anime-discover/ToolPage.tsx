import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { Bookmark, Link2, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  defaults, MAX_SAVED, readMetadata, readPage, restoreSaved,
  type GalleryFilters, type GalleryItem, type Metadata, type ProviderIssue,
} from './gallery';
import './styles.css';

const SAVE_KEY = 'lunar.anime-discover.saved.v1';
const names = { 'waifu-im': 'Waifu.im', nekosbest: 'NEKOSBEST' };
const emptyMetadata: Metadata = { tags: [], categories: [] };
type Feed = { items: GalleryItem[]; hasMore: boolean; issues: ProviderIssue[]; loaded: number; loading: boolean };
const emptyFeed: Feed = { items: [], hasMore: false, issues: [], loaded: 0, loading: true };

function getSaved() {
  try {
    const value = localStorage.getItem(SAVE_KEY);
    return value && value.length <= 256_000 ? restoreSaved(JSON.parse(value)) : [];
  } catch {
    return [];
  }
}

export default function AnimeDiscover() {
  const [filters, setFilters] = useState(defaults);
  const [query, setQuery] = useState('');
  const [metadata, setMetadata] = useState<Metadata>();
  const [feed, setFeed] = useState(emptyFeed);
  const [page, setPage] = useState(1);
  const [version, refresh] = useState(0);
  const [saved, setSaved] = useState(getSaved);
  const [showSaved, setShowSaved] = useState(false);
  const [notice, setNotice] = useState('');
  const [active, setActive] = useState('');
  const [manualGif, setManualGif] = useState('');
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const viewport = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController>(null);

  useEffect(() => {
    const controller = new AbortController();
    void readMetadata(controller.signal).then(result => {
      if (!controller.signal.aborted) setMetadata(result);
    }, () => {
      if (!controller.signal.aborted) setMetadata(emptyMetadata);
    });
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(motion.matches);
    motion.addEventListener('change', sync);
    return () => { controller.abort(); motion.removeEventListener('change', sync); };
  }, []);

  useEffect(() => {
    if (!metadata) return;
    const controller = new AbortController();
    request.current = controller;
    setFeed(previous => ({ ...previous, loading: true }));
    void readPage(filters, page, metadata, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setFeed(previous => {
        const unique = new Map((page === 1 ? [] : previous.items).map(item => [item.id, item]));
        for (const item of result.items) if (!unique.has(item.id)) unique.set(item.id, item);
        return { items: [...unique.values()], issues: result.issues, hasMore: result.hasMore, loaded: page, loading: false };
      });
    }, () => {
      if (controller.signal.aborted) return;
      setFeed(previous => ({
        ...previous, loading: false, loaded: page, hasMore: false,
        issues: [{ provider: filters.provider === 'waifu-im' ? 'waifu-im' : 'nekosbest', limited: false }],
      }));
    });
    return () => controller.abort();
  }, [filters, metadata, page, version]);

  const items = showSaved ? saved : feed.items;
  useEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const observer = new IntersectionObserver(entries => {
      const front = entries.find(entry => entry.isIntersecting && entry.intersectionRatio >= .55);
      if (front) {
        const id = front.target.getAttribute('data-slide');
        if (id) setActive(id);
      }
    }, { root, threshold: .55 });
    for (const item of root.querySelectorAll('[data-slide]')) observer.observe(item);
    return () => observer.disconnect();
  }, [items]);

  function resetScroll() {
    viewport.current?.scrollTo(0, 0);
    setActive('');
    setManualGif('');
    setNotice('');
  }

  function apply(next: GalleryFilters) {
    request.current?.abort();
    resetScroll();
    setShowSaved(false);
    setFilters(next);
    setPage(1);
    setFeed(emptyFeed);
  }

  function selectMode(mode: GalleryFilters['mode'] | 'saved') {
    if (mode === 'saved') {
      resetScroll();
      setShowSaved(true);
      return;
    }
    if (mode === filters.mode && showSaved) {
      resetScroll();
      setShowSaved(false);
      return;
    }
    if (mode === filters.mode) return;
    apply({
      ...filters, mode, query: query.trim(), provider: mode === 'reactions' ? 'nekosbest' : 'all',
      tag: '', orientation: 'All',
    });
  }

  function search(event: FormEvent) {
    event.preventDefault();
    apply({ ...filters, query: query.trim() });
  }

  function nextPage() {
    if (showSaved || feed.loading || !feed.hasMore || feed.issues.some(issue => issue.limited)) return;
    setPage(current => current === feed.loaded ? current + 1 : current);
  }

  function save(item: GalleryItem) {
    const exists = saved.some(entry => entry.id === item.id);
    const next = exists ? saved.filter(entry => entry.id !== item.id) : [item, ...saved].slice(0, MAX_SAVED);
    setSaved(next);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
      setNotice(exists ? 'Gambar dihapus dari simpanan.' : 'Gambar disimpan di perangkat.');
    } catch {
      setNotice('Perubahan hanya tersimpan selama halaman ini terbuka.');
    }
  }

  async function copy(item: GalleryItem) {
    try {
      await navigator.clipboard.writeText(item.image);
      setNotice('Tautan disalin.');
    } catch {
      setNotice('Browser tidak dapat menyalin tautan.');
    }
  }

  const reactions = (metadata?.categories ?? []).filter(item => item.format === 'gif');
  return (
    <section className="local-tool anime-discover">
      <h2 className="sr-only">Anime Discover</h2>
      <div className="anime-modes" role="group" aria-label="Jenis feed">
        <button type="button" aria-pressed={!showSaved && filters.mode === 'illustrations'} onClick={() => selectMode('illustrations')}>Ilustrasi</button>
        <button type="button" aria-pressed={!showSaved && filters.mode === 'reactions'} onClick={() => selectMode('reactions')}>Reaksi GIF</button>
        <button type="button" aria-pressed={showSaved} onClick={() => selectMode('saved')}>Tersimpan</button>
      </div>
      {!showSaved && <>
        <form className="anime-search" onSubmit={search}>
          <input type="search" aria-label="Cari gambar anime" placeholder="Cari tag atau judul anime" value={query}
            onChange={event => setQuery(event.target.value)} maxLength={80}/>
          <button type="submit" aria-label="Cari"><Search size={18} aria-hidden="true"/></button>
        </form>
        <details className="anime-filters">
          <summary>Filter</summary>
          <div>
            {filters.mode === 'illustrations' ? <>
              <label>Sumber
                <LunarSelect aria-label="Sumber" value={filters.provider} onValueChange={selectedValue => {
                  const provider = selectedValue;
                  if (provider === 'all' || provider === 'waifu-im' || provider === 'nekosbest') {
                    apply({ ...filters, provider, tag: '', orientation: 'All' });
                  }
                }}>
                  <LunarOption value="all">Semua sumber</LunarOption>
                  <LunarOption value="waifu-im">Waifu.im</LunarOption>
                  <LunarOption value="nekosbest">NEKOSBEST</LunarOption>
                </LunarSelect>
              </label>
              {filters.provider !== 'nekosbest' && <>
                <label>Tag Waifu.im
                  <LunarSelect aria-label="Tag Waifu.im" value={filters.tag} onValueChange={selectedValue => apply({ ...filters, tag: selectedValue })}>
                    <LunarOption value="">Semua tag</LunarOption>
                    {(metadata?.tags ?? []).map(tag => <LunarOption key={tag}>{tag}</LunarOption>)}
                  </LunarSelect>
                </label>
                <label>Orientasi Waifu.im
                  <LunarSelect aria-label="Orientasi Waifu.im" value={filters.orientation} onValueChange={selectedValue => {
                    const orientation = selectedValue;
                    if (orientation === 'All' || orientation === 'Portrait' || orientation === 'Landscape' || orientation === 'Square') {
                      apply({ ...filters, orientation });
                    }
                  }}>
                    <LunarOption value="All">Semua orientasi</LunarOption>
                    <LunarOption value="Portrait">Potret</LunarOption>
                    <LunarOption value="Landscape">Lanskap</LunarOption>
                    <LunarOption value="Square">Persegi</LunarOption>
                  </LunarSelect>
                </label>
              </>}
            </> : <label>Kategori reaksi
              <LunarSelect aria-label="Kategori reaksi" value={reactions.some(item => item.name === filters.reaction) ? filters.reaction : reactions[0]?.name ?? 'hug'}
                onValueChange={selectedValue => apply({ ...filters, reaction: selectedValue })}>
                {reactions.length ? reactions.map(item => <LunarOption key={item.name}>{item.name}</LunarOption>) : <LunarOption value="hug">Hug</LunarOption>}
              </LunarSelect>
            </label>}
          </div>
        </details>
      </>}
      {notice && <p role="status" className="anime-status">{notice}</p>}
      {!showSaved && feed.issues.length > 0 && <p role={items.length ? 'status' : 'alert'} className="anime-status">
        {feed.issues.map(issue => names[issue.provider] + (issue.limited ? ' membatasi permintaan.' : ' belum merespons.')).join(' ')}
      </p>}
      {items.length > 0 && <div className="anime-feed" ref={viewport} tabIndex={0} role="region"
        aria-label={showSaved ? 'Feed tersimpan' : 'Feed Anime Discover'} onScroll={event => {
          const el = event.currentTarget;
          if (el.scrollTop > 8 && el.scrollHeight - el.clientHeight - el.scrollTop < el.clientHeight * .7) nextPage();
        }}>
        {items.map((item, index) => {
          const isSaved = saved.some(entry => entry.id === item.id);
          const visible = active ? active === item.id : index === 0;
          const playing = !item.animated || (visible && (!reduced || manualGif === item.id));
          return <article key={item.id} className="anime-slide" data-slide={item.id} aria-label={item.title}>
            <div className="anime-media">
              {playing ? <img src={item.image} alt={item.title} width={item.width} height={item.height}
                loading={index < 2 ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer"/>
                : reduced && visible && <button type="button" onClick={() => setManualGif(item.id)}>Putar GIF</button>}
            </div>
            <div className="anime-caption">
              <div><h3>{item.title}</h3><p>{[item.artist, names[item.provider]].filter(Boolean).join(' · ')}</p></div>
              <div className="anime-actions">
                {item.source && <a href={item.source} target="_blank" rel="noopener noreferrer">Buka sumber</a>}
                <button type="button" onClick={() => void copy(item)} aria-label="Salin tautan gambar"><Link2 size={19} aria-hidden="true"/></button>
                <button type="button" aria-label="Simpan gambar" aria-pressed={isSaved} onClick={() => save(item)}><Bookmark size={19} aria-hidden="true"/></button>
              </div>
            </div>
          </article>;
        })}
      </div>}
      {showSaved && items.length === 0 && <p>Belum ada gambar tersimpan.</p>}
      {!showSaved && feed.loading && <p role="status">Memuat gambar…</p>}
      {!showSaved && !feed.loading && !items.length && feed.issues.length === 0 && <p>Tidak ada hasil. Coba tag atau kategori lain.</p>}
      {!showSaved && !feed.loading && feed.issues.length > 0 && <button type="button" onClick={() => refresh(value => value + 1)}>Coba lagi</button>}
      {!showSaved && !feed.loading && feed.hasMore && !feed.issues.some(issue => issue.limited) &&
        <button type="button" onClick={nextPage}>Muat gambar berikutnya</button>}
    </section>
  );
}
