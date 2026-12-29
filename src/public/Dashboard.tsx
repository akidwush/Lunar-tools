import { ChevronDown, Menu, Moon, Search, X } from 'lucide-react';
import { useRef, type Ref } from 'react';
import ToolGlyph from '../tools/ToolGlyph';
import type { SiteSettings } from '../platform/contracts';
import type { Catalog } from './catalog';

export type CatalogView = {
  categoryId: string;
  query: string;
  expanded: boolean;
};

type Props = {
  catalog: Catalog | null;
  error: string;
  retry: () => void;
  settings: Partial<SiteSettings>;
  videoUrl: string | null;
  heading: Ref<HTMLHeadingElement>;
  view: CatalogView;
  changeView: (update: Partial<CatalogView>) => void;
  openMenu: () => void;
  openTool: (id: string) => void;
};

function Hero({ video, banner }: { video?: string; banner?: string }) {
  if (!video && !banner) return null;
  return (
    <section className="hero" aria-label="Banner website">
      {video
        ? <video src={video} poster={banner || undefined} controls playsInline loop preload="none" />
        : <img src={banner} alt="" referrerPolicy="no-referrer" />}
    </section>
  );
}

export default function Dashboard({ catalog, error, retry, settings, videoUrl, heading, view, changeView, openMenu, openTool }: Props) {
  const search = useRef<HTMLInputElement>(null);
  const categories = [{ id: 'all', name: 'Semua' }, ...(catalog?.categories ?? [])];
  const selected = categories.find(({ id }) => id === view.categoryId) ?? categories[0];
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const query = view.query.trim().toLowerCase();
  const filtered = (catalog?.tools ?? []).filter((tool) =>
    (selected.id === 'all' || tool.category_id === selected.id) &&
    [tool.name, names.get(tool.category_id) ?? ''].some((text) => text.toLowerCase().includes(query)));
  const collapsible = selected.id === 'all' && !query && filtered.length > 6;
  const displayed = collapsible && !view.expanded ? filtered.slice(0, 6) : filtered;

  return (
    <main className="catalog-shell">
      <header className="catalog-header">
        <div className="catalog-brand">
          {settings.logo
            ? <img src={settings.logo} alt="" referrerPolicy="no-referrer" />
            : <Moon size={22} strokeWidth={1.75} aria-hidden="true" />}
          <h1 ref={heading} tabIndex={-1}>{settings.name || 'Lunartools.my.id'}</h1>
        </div>
        <button className="chrome-icon-button" type="button" aria-label="Menu" onClick={openMenu}>
          <Menu size={22} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>

      {settings.maintenance && <p role="status" className="platform-maintenance">{settings.maintenanceMessage || 'Website sedang maintenance.'}</p>}
      <Hero video={settings.video || videoUrl || undefined} banner={settings.banner} />

      <section className="catalog-section" aria-labelledby="catalog-title">
        <h2 id="catalog-title">Katalog tool</h2>
        <div className="catalog-search">
          <Search size={20} strokeWidth={1.75} aria-hidden="true" />
          <input ref={search} type="search" aria-label="Cari tools" placeholder="Cari tools" value={view.query}
            onChange={(event) => changeView({ query: event.target.value })} />
          {view.query && (
            <button className="chrome-icon-button" type="button" aria-label="Bersihkan pencarian" onClick={() => {
              changeView({ query: '' });
              search.current?.focus();
            }}>
              <X size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="catalog-filters" role="group" aria-label="Kategori">
          {categories.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={id === selected.id} onClick={() => changeView({ categoryId: id })}>
              {name}
            </button>
          ))}
        </div>
        {catalog && <p className="catalog-count" role="status">{filtered.length} tool</p>}

        {displayed.length > 0 ? (
          <ul id="catalog-grid" className="catalog-grid" aria-label="Grid tools">
            {displayed.map((tool) => {
              const status = tool.maintenance ? 'Maintenance' : tool.allowed ? '' : tool.access_policy === 'vvip' ? 'VIP' : 'Perlu masuk';
              return (
                <li key={tool.id}>
                  <button type="button" className="catalog-tool" onClick={() => openTool(tool.id)}>
                    <ToolGlyph id={tool.id} />
                    <span className="catalog-tool-label">
                      <strong>{tool.name}</strong>
                      {status && <small>{status}</small>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="catalog-empty">
            <p role={error ? 'alert' : !catalog ? 'status' : undefined}>
              {error || (!catalog ? 'Memuat katalog...' : query ? 'Tool tidak ditemukan.' : 'Belum ada tool di kategori ini.')}
            </p>
            {error && <button type="button" className="chrome-button" onClick={retry}>Coba lagi</button>}
          </div>
        )}

        {collapsible && (
          <button type="button" className="catalog-more chrome-button" aria-expanded={view.expanded} aria-controls="catalog-grid"
            onClick={() => changeView({ expanded: !view.expanded })}>
            {view.expanded ? 'Tutup' : 'Lainnya'}
            <ChevronDown size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </section>
    </main>
  );
}
