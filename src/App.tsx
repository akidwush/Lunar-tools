import { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import {
  ArrowLeft, Bell, CircleHelp, Heart, History, LogIn, LogOut, MessageSquare, Star, UserRound,
} from 'lucide-react';
import { api } from './auth/client';
import { useFavicon, useWebsite } from './platform/client';
import { isAnnouncementRead, listenForDownloads, useLibrary } from './platform/library';
import { Library, Profile, PublicFeedback, SitePage } from './platform/PublicPages';
import Dashboard, { type CatalogView } from './public/Dashboard';
import ToolPage from './public/ToolPage';
import { useCatalog } from './public/useCatalog';

const menuItems = [
  ['login', 'Masuk', LogIn],
  ['profile', 'Profil', UserRound],
  ['library', 'Koleksi Tool', Star],
  ['history', 'Riwayat Unduhan', History],
  ['announcements', 'Pengumuman', Bell],
  ['feedback', 'Kirim Laporan', MessageSquare],
  ['about', 'About Developer', CircleHelp],
  ['support', 'Support Developer', Heart],
] as const;

export default function App({ videoUrl = null }: { videoUrl?: string | null }) {
  const { data: catalog, error, retry } = useCatalog();
  const website = useWebsite();
  const { settings, announcements } = website.data;
  const { announcementReads } = useLibrary();
  const unread = announcements.filter((item) => !isAnnouncementRead(item, announcementReads)).length;
  const role = catalog?.role ?? 'guest';

  const [view, setView] = useState<CatalogView>({ categoryId: 'all', query: '', expanded: false });
  const [path, setPath] = useState(() => window.location.hash.slice(1).replace(/^\//, ''));
  const heading = useRef<HTMLHeadingElement>(null);
  const lastPath = useRef(path);

  useEffect(listenForDownloads, []);
  useFavicon(settings.favicon);
  useEffect(() => {
    if (settings.name) document.title = settings.name;
  }, [settings.name]);
  useEffect(() => {
    function sync() {
      setPath(window.location.hash.slice(1).replace(/^\//, ''));
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    heading.current?.focus({ preventScroll: true });
  }, [path]);

  function navigate(page: string) {
    if (page === 'login') window.location.href = '/login';
    else window.location.hash = '/' + page;
  }
  async function logout() {
    try {
      await api('auth/logout', {});
      window.location.href = '/';
    } catch {
      retry();
    }
  }

  const toolId = path.startsWith('tools/') ? path.slice(6) : undefined;
  const tool = toolId ? catalog?.tools.find((entry) => entry.id === toolId) : undefined;
  const title = toolId ? tool?.name ?? 'Tool'
    : path === 'menu' ? 'Menu'
      : menuItems.find(([id]) => id === path)?.[1] ?? 'Halaman tidak tersedia';

  return (
    <MotionConfig reducedMotion="user">
      {!path ? (
        <Dashboard catalog={catalog} error={error} retry={retry} settings={settings} videoUrl={videoUrl}
          heading={heading} view={view} changeView={(update) => setView((current) => ({ ...current, ...update }))}
          openMenu={() => navigate('menu')} openTool={(id) => navigate('tools/' + id)} />
      ) : (
        <main className={'route-shell' + (toolId ? ' route-workspace' : '')}>
          <header className="route-header">
            <button type="button" className="chrome-icon-button route-back" aria-label="Kembali ke dashboard" onClick={() => navigate('')}>
              <ArrowLeft size={22} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
          </header>
          {path === 'menu' ? (
            <nav className="route-menu" aria-label="Menu utama">
              {menuItems.filter(([id]) => id === 'login' ? role === 'guest' : id !== 'profile' || role !== 'guest')
                .map(([id, label, Icon]) => (
                  <button key={id} type="button" className="route-item"
                    aria-label={id === 'announcements' && unread ? label + ', ' + unread + ' belum dibaca' : undefined}
                    onClick={() => navigate(id)}>
                    <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                    {label}
                    {id === 'announcements' && unread > 0 && <span className="platform-unread" aria-hidden="true">{unread}</span>}
                  </button>
                ))}
              {role !== 'guest' && <button type="button" className="route-item" onClick={() => void logout()}>
                <LogOut size={22} strokeWidth={1.75} aria-hidden="true" />
                Keluar
              </button>}
            </nav>
          ) : toolId ? (
            <ToolPage key={path} id={toolId} tool={tool} maintenanceMessage={settings.maintenanceMessage} />
          ) : path === 'about' || path === 'support' || path === 'announcements' ? (
            <SitePage kind={path} {...website} />
          ) : path === 'history' || path === 'library' ? (
            <Library history={path === 'history'} catalog={catalog} />
          ) : path === 'profile' ? <Profile />
            : path === 'feedback' ? <PublicFeedback />
              : <section className="route-card"><p>Halaman tidak tersedia.</p></section>}
        </main>
      )}
    </MotionConfig>
  );
}
