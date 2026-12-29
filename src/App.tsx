import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import {
  ArrowLeft, Bell, CircleHelp, Heart, History, LogIn, LogOut, MessageSquare, Star, UserRound, Grid2X2, House,
} from 'lucide-react';
import { api } from './auth/client';
import { useFavicon, useWebsite } from './platform/client';
import { isAnnouncementRead, listenForDownloads, useLibrary } from './platform/library';
import { Library, Profile, PublicFeedback, SitePage } from './platform/PublicPages';
import Dashboard, { type CatalogView } from './public/Dashboard';
import ToolPage from './public/ToolPage';
import { useCatalog } from './public/useCatalog';
import { useLauncherSwipe } from './platform/motion/useLauncherSwipe';
import { useBottomNavigationTap } from './platform/motion/useBottomNavigationTap';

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
  const { announcementReads, recent, downloads } = useLibrary();
  const [profileTab, setProfileTab] = useState<'recent' | 'downloads'>('recent');
  const unread = announcements.filter((item) => !isAnnouncementRead(item, announcementReads)).length;
  const role = catalog?.role ?? 'guest';

  const [view, setView] = useState<CatalogView>({ categoryId: 'all', query: '', expanded: false });
  const [path, setPath] = useState(() => window.location.hash.slice(1).replace(/^\//, ''));
  const heading = useRef<HTMLHeadingElement>(null);
  const lastPath = useRef(path);
  const toolOrigin = useRef('');

  useEffect(listenForDownloads, []);
  useFavicon(settings.favicon);
  useEffect(() => {
    if (settings.name) document.title = settings.name;
  }, [settings.name]);
  useEffect(() => {
    function sync() {
      setPath(window.location.hash.slice(1).replace(/^\//, ''));
    }
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useLayoutEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    // Reset the new route, not the old scrolling surface.
    window.scrollTo({top:0,left:0,behavior:"instant"});
    heading.current?.focus({ preventScroll: true });
  }, [path]);

  const navigate = useCallback((page: string) => {
    if (page === 'login') window.location.href = '/login';
    else window.location.hash = '/' + page;
  }, []);
  useLauncherSwipe(path,navigate);
  const navTap=useBottomNavigationTap();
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
  const isLauncher = !path || path === 'all-tools';
  const isMe = path === 'menu';
  const showNav = !path || isMe;
  const title = toolId ? tool?.name ?? 'Tool'
    : path === 'menu' ? 'Saya'
      : menuItems.find(([id]) => id === path)?.[1] ?? 'Halaman tidak tersedia';

  return (
    <MotionConfig reducedMotion="user">
      {isLauncher ? (
        <Dashboard key={path} catalog={catalog} error={error} retry={retry} settings={settings} videoUrl={videoUrl}
          heading={heading} view={view} changeView={(update) => setView((current) => ({ ...current, ...update }))}
          allTools={path==='all-tools'} openMenu={() => navigate('menu')}
          openAll={() => {setView(current=>({...current,categoryId:'all'}));navigate('all-tools')}}
          closeAll={() => {setView(current=>({...current,categoryId:'all',query:''}));navigate('')}}
          openTool={(id) => {toolOrigin.current=path;navigate('tools/' + id)}} />
      ) : (
        <main key={path} className={'route-shell' + (toolId ? ' route-workspace' : isMe ? ' launcher-me' : '')}>
          <header className="route-header">
            <button type="button" className="chrome-icon-button route-back" aria-label="Kembali ke dashboard" onClick={() => navigate(toolId ? toolOrigin.current : '')}>
              <ArrowLeft size={22} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
          </header>
          {path === 'menu' ? (
            <div className="launcher-profile-content">
              <section className="launcher-profile-identity">
                <span className="launcher-avatar"><UserRound size={38} strokeWidth={1.8} aria-hidden="true"/></span>
                <div><h2>{role==='guest'?'Masuk ke Lunar':role==='vvip'?'Akun VIP':role==='suspended'?'Akun ditangguhkan':'Akun Member'}</h2>
                {role==='guest'?<p>Belum masuk</p>:<Profile compact/>}</div>
              </section>
              <section className="launcher-membership"><div><h2>Keanggotaan Lunar</h2><p>{role==='guest'?'Belum masuk':role==='vvip'?'VIP aktif':role==='suspended'?'Ditangguhkan':'Member'}</p></div>
                <button type="button" onClick={()=>navigate(role==='guest'?'login':'profile')}>{role==='guest'?'Masuk':'Detail'}</button>
              </section>
              <div className="launcher-me-shortcuts"><button type="button" onClick={()=>navigate('library')}><Star size={21} strokeWidth={2} aria-hidden="true"/>Koleksi</button><button type="button" onClick={()=>navigate('history')}><History size={21} strokeWidth={2} aria-hidden="true"/>Unduhan</button></div>
              <section className="launcher-profile-activity" aria-label="Aktivitas saya">
                <div className="launcher-profile-tabs" role="group" aria-label="Aktivitas">
                  <button type="button" aria-pressed={profileTab==='recent'} onClick={()=>setProfileTab('recent')}>Terakhir digunakan</button>
                  <button type="button" aria-pressed={profileTab==='downloads'} onClick={()=>setProfileTab('downloads')}>Unduhan</button>
                </div>
                {profileTab==='recent' ? (
                  recent.some(id=>catalog?.tools.some(t=>t.id===id))? <ul className="launcher-activity-list">{recent.flatMap(id=>{const entry=catalog?.tools.find(t=>t.id===id);return entry?[entry]:[]}).slice(0,4).map(entry=><li key={entry.id}><button type="button" onClick={()=>{toolOrigin.current='menu';navigate('tools/'+entry.id)}}>{entry.name}</button></li>)}</ul>
                    : <div className="launcher-activity-empty"><History size={30} strokeWidth={1.65} aria-hidden="true"/><p>Belum ada tool yang digunakan.</p><button type="button" onClick={()=>navigate('all-tools')}>Buka Tools</button></div>
                ) : downloads.length ? <ul className="launcher-activity-list">{downloads.slice(0,4).map(file=><li key={file.id}><button type="button" onClick={()=>navigate('history')}>{file.name}</button></li>)}</ul>
                    : <div className="launcher-activity-empty"><History size={30} strokeWidth={1.65} aria-hidden="true"/><p>Belum ada unduhan.</p></div>}
              </section>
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
            </nav></div>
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
      {showNav && <nav className="launcher-bottom-nav" aria-label="Navigasi utama">
        <button type="button" aria-current={!path?'page':undefined} {...navTap(()=>navigate(''))}><House size={22} strokeWidth={2} aria-hidden="true"/><span>Home</span></button>
        <button type="button" aria-current={path==='all-tools'?'page':undefined} {...navTap(()=>{setView(current=>({...current,categoryId:'all',query:''}));navigate('all-tools')})}><Grid2X2 size={22} strokeWidth={2} aria-hidden="true"/><span>Tools</span></button>
        <button type="button" aria-label="Menu" aria-current={isMe?'page':undefined} {...navTap(()=>navigate('menu'))}><UserRound size={22} strokeWidth={2} aria-hidden="true"/><span>Saya</span></button>
      </nav>}
    </MotionConfig>
  );
}
