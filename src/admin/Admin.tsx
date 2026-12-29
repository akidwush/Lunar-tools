import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {ChevronDown,Search,Menu,X,Users as UsersIcon,LayoutGrid,FolderTree,LayoutDashboard,Settings,Calendar,ClipboardList,MessageSquare,House,LogOut} from 'lucide-react';
import Categories,{type Category} from './Categories';
import {api} from '../auth/client';
import Users from './Users';
import CatalogSync from './CatalogSync';
import Platform,{type PlatformPanel} from './Platform';

type Tool={
 id:string;name:string;category_id:string;access_policy:'guest'|'member'|'vvip';
 active:boolean;sort_order:number;version:number;maintenance:boolean;maintenance_message:string;
};
type Status='loading'|'login'|'denied'|'ready';
const accessLabel:Record<Tool['access_policy'],string>={guest:'Publik',member:'Member',vvip:'VIP'};

export default function Admin(){
 const [panel,setPanel]=useState<'users'|'tools'|'categories'|PlatformPanel>('users');
 const [drawer,setDrawer]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const menu=useRef<HTMLButtonElement>(null);
 const sections=[{id:'overview',label:'Ringkasan',Icon:LayoutDashboard},{id:'users',label:'Management Pengguna',Icon:UsersIcon},{id:'tools',label:'Management Tools',Icon:LayoutGrid},{id:'categories',label:'Management Kategori',Icon:FolderTree},{id:'website',label:'Pengaturan Website',Icon:Settings},{id:'announcements',label:'Pengumuman',Icon:Calendar},{id:'audit',label:'Log Audit',Icon:ClipboardList},{id:'feedback',label:'Laporan Pengguna',Icon:MessageSquare}] as const;
 const title=sections.find(section=>section.id===panel)?.label;
 useEffect(()=>{
  const media=window.matchMedia('(min-width: 761px)');
  const close=()=>{if(media.matches)setDrawer(false)};
  media.addEventListener('change',close);
  return()=>media.removeEventListener('change',close);
 },[]);
 useEffect(()=>{
  const node=dialog.current;
  if(!node)return;
  if(drawer&&!node.open){node.showModal();const previous=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{node.close();document.body.style.overflow=previous;menu.current?.focus()}}
 },[drawer]);
 const navigation=(mobile=false)=> <nav aria-label={mobile?"Navigasi admin mobile":"Navigasi admin desktop"}>{sections.map(({id,label,Icon})=><button key={id} type="button" aria-current={panel===id?'page':undefined} onClick={()=>{setPanel(id);setDrawer(false)}}><Icon size={20} strokeWidth={1.75} aria-hidden="true"/>{label}</button>)}</nav>;
 const [status,setStatus]=useState<Status>('loading');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [tools,setTools]=useState<Tool[]>([]);
 const [cats,setCats]=useState<Category[]>([]);
 const [canSync,setCanSync]=useState(false);
 const [edit,setEdit]=useState<Tool|null>(null);
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('all');
 const editHeading=useRef<HTMLHeadingElement>(null);
 const editTrigger=useRef<HTMLButtonElement>(null);

 useEffect(()=>{
  if(panel!=='tools'||!edit?.id)return;
  const heading=editHeading.current;
  heading?.focus({preventScroll:true});
  heading?.scrollIntoView({block:'start'});
 },[panel,edit?.id]);

 async function load(){
  const session=await api('session');
  if(!session.admin){setStatus(session.user?'denied':'login');return;}
  const catalog=await api('admin/catalog');
  setTools(catalog.tools);setCats(catalog.categories);setCanSync(catalog.canSync===true);setStatus('ready');
 }
 useEffect(()=>{
  document.title='Lunar Control';
  const meta=document.createElement('meta');
  meta.name='robots';meta.content='noindex,nofollow';document.head.append(meta);
  void load().catch(reason=>{setError(reason instanceof Error?reason.message:'Gagal memuat dashboard');setStatus('login')});
  return()=>meta.remove();
 },[]);

 const shown=useMemo(()=>tools.filter(tool=>
  (filter==='all'||tool.category_id===filter)&&
  (tool.name.toLowerCase().includes(query.trim().toLowerCase())||tool.id.toLowerCase().includes(query.trim().toLowerCase()))
 ),[tools,filter,query]);

 async function action(work:()=>Promise<void>){
  setBusy(true);setError('');
  try{await work()}catch(reason){setError(reason instanceof Error?reason.message:'Permintaan gagal')}
  finally{setBusy(false)}
 }
 function login(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=new FormData(event.currentTarget);
  void action(async()=>{await api('auth/login',{email:form.get('email'),password:form.get('password')});await load()});
 }
 function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!edit||edit.version<1)return;
  void action(async()=>{await api('admin/tools',edit);closeEditor();await load()});
 }
 function closeEditor(){
  setEdit(null);
  requestAnimationFrame(()=>editTrigger.current?.focus());
 }
 function logout(){
  void action(async()=>{await api('auth/logout',{});setTools([]);setEdit(null);setStatus('login')});
 }

 return <div className={"admin-core"+(status==='ready'?" admin-workspace":"")}>
  {status==='ready'&&<><aside className="admin-sidebar"><strong>Lunar Control</strong>{navigation()}</aside><dialog id="admin-mobile-drawer" ref={dialog} className="admin-drawer" aria-label="Navigasi admin mobile" onCancel={event=>{event.preventDefault();setDrawer(false)}} onClick={event=>{if(event.target===event.currentTarget)setDrawer(false)}}><div className="admin-drawer-head"><strong>Lunar Control</strong><button type="button" className="admin-button-secondary admin-icon" aria-label="Tutup menu" onClick={()=>setDrawer(false)}><X size={22} strokeWidth={1.75} aria-hidden="true"/></button></div>{navigation(true)}</dialog></>}
  <main className="admin-main">
  <header className="admin-header">
   {status==='ready'&&<button ref={menu} className="admin-menu" type="button" aria-label="Buka menu" aria-expanded={drawer} aria-controls="admin-mobile-drawer" onClick={()=>setDrawer(true)}><Menu size={22} strokeWidth={1.75} aria-hidden="true"/></button>}<h1>{status==='ready'?title:'Dashboard Admin'}</h1>
   <div className="admin-header-actions">
    <a className="admin-website-link" href="/" aria-label="Website">
     <House size={22} strokeWidth={1.75} aria-hidden="true"/><span>Website</span>
    </a>
    {status==='ready'&&<button className="admin-button-secondary" aria-label="Keluar" disabled={busy} onClick={logout}>
     <LogOut size={22} strokeWidth={1.75} aria-hidden="true"/><span>Keluar</span>
    </button>}
   </div>
  </header>
  {error&&<p role="alert" className="admin-error">{error}</p>}
  {status==='loading'?<p>Memuat sesi...</p>:
   status==='login'?<form className="vision-glass admin-panel" onSubmit={login}>
    <h2>Masuk admin</h2>
    <label>Email<input name="email" type="email" required autoComplete="username"/></label>
    <label>Kata sandi<input name="password" type="password" required autoComplete="current-password"/></label>
    <button disabled={busy}>Masuk</button>
   </form>:
   status==='denied'?<section className="vision-glass admin-panel"><p>Akun bukan admin aktif.</p><button disabled={busy} onClick={logout}>Keluar</button></section>:
   <>
    {panel!=='users'&&panel!=='tools'&&panel!=='categories'&&<Platform key={panel} panel={panel}/>}
    <div hidden={panel!=='users'}><Users/></div>
    <div hidden={panel!=='categories'}><Categories categories={cats} onSaved={load}/></div>
    <div hidden={panel!=='tools'} className={'admin-tools-workspace'+(edit?' admin-tools-editing':'')}>
    {edit&&<form className="vision-glass admin-panel admin-editor" onSubmit={save}>
     <div className="admin-section-heading"><h2 ref={editHeading} tabIndex={-1}>Edit tool</h2><span className="admin-person-id">{edit.id}</span></div>
     <label>Nama<input required maxLength={80} value={edit.name} onChange={event=>setEdit({...edit,name:event.target.value})}/></label>
     <div className="admin-form-grid">
      <label>Kategori<select required value={edit.category_id} onChange={event=>setEdit({...edit,category_id:event.target.value})}>
       {cats.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
      </select></label>
      <label>Akses<select value={edit.access_policy} onChange={event=>setEdit({...edit,access_policy:event.target.value as Tool['access_policy']})}>
       <option value="guest">Publik</option><option value="member">Member</option><option value="vvip">VIP</option>
      </select></label>
     </div>
     <label>Urutan<input type="number" value={edit.sort_order} onChange={event=>setEdit({...edit,sort_order:Number(event.target.value)})}/></label>
     <label className="admin-toggle"><input type="checkbox" checked={edit.active} onChange={event=>setEdit({...edit,active:event.target.checked})}/>Aktif</label>
     <label className="admin-toggle"><input type="checkbox" checked={edit.maintenance} onChange={event=>setEdit({...edit,maintenance:event.target.checked})}/>Maintenance</label>
     <label>Pesan maintenance<input maxLength={300} value={edit.maintenance_message} onChange={event=>setEdit({...edit,maintenance_message:event.target.value})}/></label>
     <div className="admin-form-actions">
      <button disabled={busy}>{busy?'Menyimpan...':'Simpan perubahan'}</button>
      <button type="button" className="admin-button-secondary" disabled={busy} onClick={closeEditor}>Batal</button>
     </div>
    </form>}
    <section className="vision-glass admin-panel" aria-labelledby="admin-tools-title">
     <div className="admin-section-heading">
      <h2 id="admin-tools-title">Daftar tool</h2>
      <span className="admin-count">{tools.length} tools</span>
     </div>
     <div className="admin-toolbar">
      <label className="admin-search">
       <Search size={20} strokeWidth={1.75} aria-hidden="true"/>
       <span className="admin-visually-hidden">Cari tools</span>
       <input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Cari tools"/>
      </label>
      <label className="admin-select-wrap">
       <span className="admin-visually-hidden">Filter kategori</span>
       <select aria-label="Filter kategori" value={filter} onChange={event=>setFilter(event.target.value)}>
        <option value="all">Semua kategori</option>
        {cats.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
       </select>
       <ChevronDown size={20} strokeWidth={1.75} aria-hidden="true"/>
      </label>
     </div>
     {canSync&&<div className="admin-sync-toolbar"><CatalogSync categories={cats} onSynced={load}/></div>}
     <div className="admin-tool-list">
      {shown.length===0?<p className="admin-empty">{tools.length===0?'Belum ada tools':'Tools tidak ditemukan'}</p>:shown.map(tool=>
       <button type="button" className={'admin-tool admin-tool-row'+(edit?.id===tool.id?' admin-tool-selected':'')} key={tool.id}
        onClick={event=>{
         editTrigger.current=event.currentTarget;
         if(edit?.id===tool.id){
          editHeading.current?.focus({preventScroll:true});
          editHeading.current?.scrollIntoView({block:'start'});
         }else setEdit(tool);
        }}>
        <span className="admin-person">
         <strong>{tool.name}</strong>
         <span className="admin-person-id">{tool.id}</span>
        </span>
        <span className="admin-tool-meta">
         <span className="admin-tool-access">{cats.find(category=>category.id===tool.category_id)?.name||tool.category_id} · {accessLabel[tool.access_policy]}</span>
         <span className={'admin-status'+(!tool.active||tool.maintenance?' admin-status-warning':'')}>
          {!tool.active?'Nonaktif':tool.maintenance?'Maintenance':'Aktif'}
         </span>
        </span>
       </button>
      )}
     </div>
    </section>
    </div>
   </>}
 </main></div>;
}
