import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {ChevronDown,Search,Menu,X,Users as UsersIcon,Wrench,Layers} from 'lucide-react';
import Categories,{type Category} from './Categories';
import {api} from '../auth/client';
import Users from './Users';
import CatalogSync from './CatalogSync';

type Tool={
 id:string;name:string;category_id:string;access_policy:'guest'|'member'|'vvip';
 active:boolean;sort_order:number;version:number;maintenance:boolean;maintenance_message:string;
};
type Status='loading'|'login'|'denied'|'ready';
type Implementation={id:string;name:string;category_id:string};
const statuses={active:'Aktif',inactive:'Nonaktif',maintenance:'Maintenance',unregistered:'Belum terdaftar'} as const;
type ToolStatus=keyof typeof statuses;
const accessLabel:Record<Tool['access_policy'],string>={guest:'Publik',member:'Member',vvip:'VIP'};
const statusOf=(tool:Tool):ToolStatus=>!tool.active?'inactive':tool.maintenance?'maintenance':'active';

export default function Admin(){
 const [panel,setPanel]=useState<'users'|'tools'|'categories'>('users');
 const [drawer,setDrawer]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const menu=useRef<HTMLButtonElement>(null);
 const editorTitle=useRef<HTMLHeadingElement>(null);
 const toolsTitle=useRef<HTMLHeadingElement>(null);
 const sections=[{id:'users',label:'Management Pengguna',Icon:UsersIcon},{id:'tools',label:'Management Tools',Icon:Wrench},{id:'categories',label:'Management Kategori',Icon:Layers}] as const;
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
 const navigation=(mobile=false)=> <nav aria-label={mobile?"Navigasi admin mobile":"Navigasi admin desktop"}>{sections.map(({id,label,Icon})=><button key={id} type="button" aria-current={panel===id?'page':undefined} onClick={()=>{setPanel(id);setDrawer(false)}}><Icon size={18} aria-hidden="true"/>{label}</button>)}</nav>;
 const [status,setStatus]=useState<Status>('loading');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [tools,setTools]=useState<Tool[]>([]);
 const [implementations,setImplementations]=useState<Implementation[]>([]);
 const [cats,setCats]=useState<Category[]>([]);
 const [canSync,setCanSync]=useState(false);
 const [edit,setEdit]=useState<Tool|null>(null);
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('all');
 const [statusFilter,setStatusFilter]=useState('all');
 const [notice,setNotice]=useState('');

 async function load(){
  const session=await api('session');
  if(!session.admin){setStatus(session.user?'denied':'login');return;}
  const catalog=await api('admin/catalog');
  setTools(catalog.tools);setImplementations(catalog.implementations);setCats(catalog.categories);setCanSync(catalog.canSync===true);setStatus('ready');
 }
 useEffect(()=>{
  document.title='Lunar Control';
  const meta=document.createElement('meta');
  meta.name='robots';meta.content='noindex,nofollow';document.head.append(meta);
  void load().catch(reason=>{setError(reason instanceof Error?reason.message:'Gagal memuat dashboard');setStatus('login')});
  return()=>meta.remove();
 },[]);

 const rows=useMemo(()=>{
  const registeredIds=new Set(tools.map(tool=>tool.id));
  return [
   ...tools.map(tool=>({id:tool.id,name:tool.name,category_id:tool.category_id,status:statusOf(tool),tool})),
   ...implementations.filter(tool=>!registeredIds.has(tool.id)).map(tool=>({...tool,status:'unregistered' as const,tool:null})),
  ];
 },[tools,implementations]);
 const search=query.trim().toLowerCase();
 const categoryCounts=useMemo(()=>{
  const counts=new Map<string,number>();
  for(const row of rows)counts.set(row.category_id,(counts.get(row.category_id)??0)+1);
  return counts;
 },[rows]);
 const shown=rows.filter(row=>(filter==='all'||row.category_id===filter)&&
  (statusFilter==='all'||row.status===statusFilter)&&
  (row.name.toLowerCase().includes(search)||row.id.toLowerCase().includes(search)));
 const editId=edit?.id;
 useEffect(()=>{
  if(panel==='tools'&&editId){
   editorTitle.current?.focus({preventScroll:true});
   editorTitle.current?.scrollIntoView({block:'nearest'});
  }
 },[editId,panel]);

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
  void action(async()=>{await api('admin/tools',edit);setEdit(null);await load();setNotice(edit.name+' disimpan.');});
 }
 function logout(){
  void action(async()=>{await api('auth/logout',{});setTools([]);setImplementations([]);setEdit(null);setNotice('');setStatus('login')});
 }
 function viewCategoryTools(id:string){
  setQuery('');setFilter(id);setStatusFilter('all');setPanel('tools');
  requestAnimationFrame(()=>toolsTitle.current?.focus());
 }

 return <div className={"admin-core"+(status==='ready'?" admin-workspace":"")}>
  {status==='ready'&&<><aside className="admin-sidebar"><strong>Lunar Control</strong>{navigation()}</aside><dialog id="admin-mobile-drawer" ref={dialog} className="admin-drawer" aria-label="Navigasi admin mobile" onCancel={event=>{event.preventDefault();setDrawer(false)}} onClick={event=>{if(event.target===event.currentTarget)setDrawer(false)}}><div className="admin-drawer-head"><strong>Lunar Control</strong><button type="button" aria-label="Tutup menu" onClick={()=>setDrawer(false)}><X size={20}/></button></div>{navigation(true)}</dialog></>}
  <main className="admin-main">
  <header className="admin-header">
   {status==='ready'&&<button ref={menu} className="admin-menu" type="button" aria-label="Buka menu" aria-expanded={drawer} aria-controls="admin-mobile-drawer" onClick={()=>setDrawer(true)}><Menu size={22}/></button>}<h1>{status==='ready'?title:'Dashboard Admin'}</h1>
   <div className="admin-header-actions"><a className="admin-website-link" href="/">Website</a>{status==='ready'&&<button className="admin-button-secondary" disabled={busy} onClick={logout}>Keluar</button>}</div>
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
    <div hidden={panel!=='users'}><Users/></div>
    <div hidden={panel!=='categories'}><Categories categories={cats} toolCounts={categoryCounts} onSaved={load} onViewTools={viewCategoryTools}/></div>
    <div hidden={panel!=='tools'} className="admin-tools-workspace">
    <section className="vision-glass admin-panel" aria-labelledby="admin-tools-title">
     <div className="admin-section-heading">
      <h2 id="admin-tools-title" tabIndex={-1} ref={toolsTitle}>Management Tools</h2>
      <span className="admin-count" role="status">{shown.length} dari {rows.length} tool</span>
     </div>
     <div className="admin-toolbar admin-tools-toolbar">
      <label className="admin-search">
       <Search size={18} aria-hidden="true"/>
       <span className="admin-visually-hidden">Cari tools</span>
       <input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Cari tools"/>
      </label>
      <label className="admin-select-wrap">
       <span className="admin-visually-hidden">Filter kategori</span>
       <select aria-label="Filter kategori" value={filter} onChange={event=>setFilter(event.target.value)}>
        <option value="all">Semua kategori</option>
        {cats.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
       </select>
       <ChevronDown size={17} aria-hidden="true"/>
      </label>
      <label className="admin-select-wrap">
       <span className="admin-visually-hidden">Filter status</span>
       <select aria-label="Filter status" value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}>
        <option value="all">Semua status</option>
        {Object.entries(statuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}
       </select>
       <ChevronDown size={17} aria-hidden="true"/>
      </label>
     </div>
     {canSync&&<div className="admin-sync-toolbar"><CatalogSync categories={cats} onSynced={load}/></div>}
     {notice&&<p className="admin-tool-notice" role="status">{notice}</p>}
     <div className="admin-tool-list">
      {shown.length===0?<p className="admin-empty">{rows.length===0?'Belum ada tools':'Tools tidak ditemukan'}</p>:shown.map(({id,name,category_id,status,tool})=>{
       const details=<>
        <span className="admin-person"><strong>{name}</strong><span className="admin-person-id">{id}</span></span>
        <span className="admin-tool-meta">
         <span className="admin-tool-access">{cats.find(category=>category.id===category_id)?.name||category_id}{tool&&' · '+accessLabel[tool.access_policy]}</span>
         <span className={'admin-status'+(status==='active'?'':' admin-status-warning')}>{statuses[status]}</span>
        </span>
       </>;
       return tool
        ? <button type="button" className={'admin-tool admin-tool-row'+(edit?.id===id?' admin-tool-selected':'')} key={id} onClick={()=>{setNotice('');setEdit(tool);}}>{details}</button>
        : <div className="admin-tool-unregistered admin-tool-row" key={id}>{details}</div>;
      })}
     </div>
    </section>
    {edit&&<form className="vision-glass admin-panel admin-editor" onSubmit={save}>
     <div className="admin-section-heading"><h2 ref={editorTitle} tabIndex={-1}>Edit tool</h2><span className="admin-person-id">{edit.id}</span></div>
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
      <button type="button" className="admin-button-secondary" disabled={busy} onClick={()=>setEdit(null)}>Batal</button>
     </div>
    </form>}
    </div>
   </>}
 </main></div>;
}
