import { Moon, Search, X } from 'lucide-react';
import { useEffect, useRef, useState, type Ref } from 'react';
import ToolGlyph from '../tools/ToolGlyph';
import type { SiteSettings } from '../platform/contracts';
import { useLibrary } from '../platform/library';
import type { Catalog, Tool } from './catalog';

export type CatalogView = { categoryId: string; query: string; expanded: boolean };
type Props = {
  catalog: Catalog | null; error: string; retry: () => void; settings: Partial<SiteSettings>;
  videoUrl: string | null; heading: Ref<HTMLHeadingElement>;
  view: CatalogView; changeView: (update: Partial<CatalogView>) => void;
  allTools?: boolean; closeAll: () => void;
  openTool: (id: string) => void;
};

const DEFAULT_BANNER = '/lunar-banner.svg';

function Hero({ video, banner, hidden }: { video?: string; banner?: string; hidden: boolean }) {
  const [videoFailed,setVideoFailed]=useState(false);
  const [bannerFailed,setBannerFailed]=useState(false);
  const player=useRef<HTMLVideoElement>(null);
  const syncHidden=useRef<((hidden: boolean) => void) | null>(null);
  const poster=(!bannerFailed&&banner)||DEFAULT_BANNER;
  const bannerVideo=videoFailed?undefined:video;
  useEffect(()=>{
    const currentPlayer = player.current;
    if (!currentPlayer) return;
    const element = currentPlayer;
    const frame = element.parentElement;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    let hiddenBySearch = true;
    let active = true;
    let resume = true;
    let autoMuted = false;
    let automaticMute = element.muted;
    let userChoseVolume = false;
    let lifecyclePause = false;
    let attempt = 0;

    const canPlay = () => !hiddenBySearch && !document.hidden && !motion.matches;
    function setMuted(muted: boolean) {
      automaticMute = muted;
      element.muted = muted;
    }
    async function play() {
      const current = ++attempt;
      try {
        await element.play();
      } catch (error) {
        if (!active || current !== attempt || !canPlay() ||
          !(error instanceof DOMException) || error.name !== 'NotAllowedError' || element.muted) return;
        autoMuted = true;
        setMuted(true);
        await element.play().catch(() => {});
      }
    }
    function sync() {
      if (!canPlay()) {
        attempt++;
        if (!element.paused) {
          lifecyclePause = true;
          element.pause();
        }
      } else if (resume && element.paused) void play();
    }
    function onPause() {
      if (lifecyclePause) lifecyclePause = false;
      else if (canPlay()) resume = false;
    }
    function onVolume() {
      if (element.muted !== automaticMute || element.volume !== 1) userChoseVolume = true;
    }
    function unlock(event: Event) {
      const fromBanner = event.target instanceof Node && frame?.contains(event.target);
      if (!event.isTrusted || fromBanner || !canPlay() || !autoMuted ||
        userChoseVolume || element.paused || !element.muted) return;
      if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return;
      autoMuted = false;
      setMuted(false);
      void element.play().catch(() => {
        if (!active) return;
        setMuted(true);
        if (canPlay() && resume) void element.play().catch(() => {});
      });
    }
    syncHidden.current = (hidden) => {
      hiddenBySearch = hidden;
      sync();
    };
    const onPlay = () => { resume = true; };
    element.addEventListener('play', onPlay);
    element.addEventListener('pause', onPause);
    element.addEventListener('volumechange', onVolume);
    document.addEventListener('click', unlock, true);
    document.addEventListener('keydown', unlock, true);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      active = false;
      syncHidden.current = null;
      element.removeEventListener('play', onPlay);
      element.removeEventListener('pause', onPause);
      element.removeEventListener('volumechange', onVolume);
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('keydown', unlock, true);
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      element.pause();
    };
  },[video,videoFailed]);
  useEffect(() => {
    let cancelled = false;
    // Apply after the media listeners are mounted, including after Strict Mode's effect replay.
    queueMicrotask(() => {
      if (!cancelled) syncHidden.current?.(hidden);
    });
    return () => { cancelled = true; };
  }, [hidden, video, videoFailed]);
  return <section className="hero launcher-banner" aria-label="Banner website" data-no-swipe hidden={hidden}
    onContextMenu={bannerVideo?event=>event.preventDefault():undefined}>
    {bannerVideo ? <video ref={player} src={bannerVideo} poster={poster} loop playsInline preload="metadata"
      controlsList="nodownload nofullscreen noremoteplayback noplaybackrate" disablePictureInPicture disableRemotePlayback
      draggable={false} tabIndex={-1} onError={()=>setVideoFailed(true)}/>
      : <img src={poster} alt="" referrerPolicy="no-referrer" onError={()=>{if(poster!==DEFAULT_BANNER)setBannerFailed(true)}}/>}
  </section>;
}

function LauncherTile({tool, onOpen}: {tool: Tool; onOpen: (id:string)=>void}) {
  const status = tool.maintenance ? 'Maintenance' : !tool.allowed && tool.access_policy === 'vvip' ? 'VIP' : '';
  const access = !tool.allowed && !status ? 'Perlu masuk' : status;
  return <li><button type="button" className="launcher-tile" onClick={()=>onOpen(tool.id)}
    aria-label={access ? tool.name + ', ' + access : tool.name}>
    <span className="launcher-icon"><ToolGlyph id={tool.id}/>{status && <small className={'launcher-badge'+(status==='VIP'?' is-vip':'')}>{status==='Maintenance'?'!':status}</small>}</span>
    <span className="launcher-label">{tool.name}</span>
  </button></li>;
}

export default function Dashboard({catalog,error,retry,settings,videoUrl,heading,view,changeView,allTools=false,closeAll,openTool}:Props) {
  const search = useRef<HTMLInputElement>(null);
  const {recent} = useLibrary();
  const tools = catalog?.tools ?? [];
  const categories = catalog?.categories ?? [];
  const names = new Map(categories.map(c=>[c.id,c.name]));
  const selected = categories.some(c=>c.id===view.categoryId)?view.categoryId:'all';
  const query = view.query.trim().toLowerCase();
  const filtered = tools.filter(tool=>(!allTools||selected==='all'||tool.category_id===selected)&&
    [tool.name,names.get(tool.category_id)??''].some(text=>text.toLowerCase().includes(query)));
  const recently = recent.map(id=>tools.find(t=>t.id===id)).filter((t):t is Tool=>!!t).slice(0,4);
  const primary = ['motion-2d','auto-trace'].map(id=>tools.find(t=>t.id===id)).filter((t):t is Tool=>!!t);
  const shortcuts = [...primary,...tools.filter(t=>!primary.includes(t))].slice(0,2);
  const homeTools = query?filtered:filtered.filter(t=>!shortcuts.includes(t)).slice(0,11);
  const groupedTools = !query && selected === 'all' ? filtered.filter(tool => !recently.includes(tool)) : filtered;
  const groups = [...categories.map(c=>({id:c.id,name:c.name,tools:groupedTools.filter(t=>t.category_id===c.id)})),
    {id:'other',name:'Lainnya',tools:groupedTools.filter(t=>!names.has(t.category_id))}].filter(g=>g.tools.length);
  const searchBox = <div className="catalog-search launcher-search">
    <Search size={19} strokeWidth={2} aria-hidden="true"/>
    <input ref={search} type="search" aria-label="Cari tools" placeholder="Cari tools" value={view.query}
      onChange={e=>changeView({query:e.target.value})}/>
    {view.query&&<button className="chrome-icon-button" type="button" aria-label="Bersihkan pencarian" onClick={()=>{changeView({query:''}); search.current?.focus();}}><X size={19}/></button>}
  </div>;
  return <main className={'catalog-shell launcher-shell'+(allTools?' launcher-all':' launcher-home')}>
    {allTools ? <header className="launcher-all-header"><h1 ref={heading} tabIndex={-1}>Semua Tools</h1>
      <button type="button" className="launcher-close" aria-label="Tutup semua tools" onClick={closeAll}><X size={26} strokeWidth={2.4} aria-hidden="true"/></button></header>
    : <header className="launcher-header"><div className="launcher-brand">
      {settings.logo?<img src={settings.logo} alt="" referrerPolicy="no-referrer"/>:<Moon size={27} strokeWidth={2.4} aria-hidden="true"/>}
      <h1 ref={heading} tabIndex={-1}>{settings.name||'Lunartools.my.id'}</h1>
    </div>{searchBox}</header>}
    {settings.maintenance&&<p role="status" className="platform-maintenance">{settings.maintenanceMessage||'Website sedang maintenance.'}</p>}
    {allTools ? <>
      {searchBox}
      <div className="catalog-filters launcher-filters" role="group" aria-label="Kategori">
        {[{id:'all',name:'Semua'},...categories].map(c=><button type="button" key={c.id} aria-pressed={selected===c.id} onClick={()=>changeView({categoryId:c.id})}>{c.name}</button>)}
      </div>
      {!query&&selected==='all'&&recently.length>0&&<section className="launcher-group"><h2>Terakhir digunakan</h2>
        <ul className="launcher-grid launcher-grid-four" aria-label="Terakhir digunakan">{recently.map(t=><LauncherTile key={t.id} tool={t} onOpen={openTool}/>)}</ul></section>}
      {groups.map(g=><section key={g.id} className="launcher-group"><h2>{g.name}</h2><ul className="launcher-grid launcher-grid-four" aria-label={'Kategori '+g.name}>{g.tools.map(t=><LauncherTile key={t.id} tool={t} onOpen={openTool}/>)}</ul></section>)}
    </>:<>
      <Hero key={(settings.video||videoUrl||'')+'|'+(settings.banner||'')} video={settings.video||videoUrl||undefined} banner={settings.banner} hidden={!!query}/>
      {!query&&shortcuts.length>0&&<div className="launcher-shortcuts" aria-label="Tool utama">
        {shortcuts.map((tool,index)=><button key={tool.id} type="button" className={'launcher-shortcut'+(index===1?' launcher-shortcut-primary':'')} onClick={()=>openTool(tool.id)} aria-label={tool.name}><ToolGlyph id={tool.id}/><span>{tool.name}</span></button>)}
      </div>}
      <section className="launcher-group launcher-home-group" aria-label="Katalog">
        {homeTools.length>0&&<ul className="launcher-grid launcher-grid-three" aria-label="Grid tools">
          {homeTools.map(t=><LauncherTile key={t.id} tool={t} onOpen={openTool}/>)}
        </ul>}
      </section>
    </>}
    {(!catalog||error||filtered.length===0)&&<div className="catalog-empty">
      <p role={error?'alert':!catalog?'status':undefined}>{error||(!catalog?'Memuat katalog...':query?'Tool tidak ditemukan.':'Belum ada tool di kategori ini.')}</p>
      {error&&<button type="button" className="chrome-button" onClick={retry}>Coba lagi</button>}
    </div>}
  </main>;
}
