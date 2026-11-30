import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {ChevronDown,Search} from 'lucide-react';
import Categories,{type Category} from './Categories';
import {api} from '../auth/client';
import Users from './Users';

type Tool={
 id:string;name:string;category_id:string;access_policy:'guest'|'member'|'vvip';
 active:boolean;sort_order:number;version:number;maintenance:boolean;maintenance_message:string;
};
type Status='loading'|'login'|'denied'|'ready';
const accessLabel:Record<Tool['access_policy'],string>={guest:'Publik',member:'Member',vvip:'VIP'};

export default function Admin(){
 const [status,setStatus]=useState<Status>('loading');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [tools,setTools]=useState<Tool[]>([]);
 const [cats,setCats]=useState<Category[]>([]);
 const [edit,setEdit]=useState<Tool|null>(null);
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('all');

 async function load(){
  const session=await api('session');
  if(!session.admin){setStatus(session.user?'denied':'login');return;}
  const catalog=await api('admin/catalog');
  setTools(catalog.tools);setCats(catalog.categories);setStatus('ready');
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
  void action(async()=>{await api('admin/tools',edit);setEdit(null);await load()});
 }
 function logout(){
  void action(async()=>{await api('auth/logout',{});setTools([]);setEdit(null);setStatus('login')});
 }

 return <main className="admin-core">
  <header className="admin-header">
   <div><small>Lunar Control</small><h1>Dashboard Admin</h1></div>
   <a className="admin-website-link" href="/">Website</a>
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
    <Users/>
    <Categories categories={cats} onSaved={load}/>
    <section className="vision-glass admin-panel" aria-labelledby="admin-tools-title">
     <div className="admin-section-heading">
      <h2 id="admin-tools-title">Management Tools</h2>
      <span className="admin-count">{tools.length} tools</span>
     </div>
     <div className="admin-toolbar">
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
     </div>
     <div className="admin-tool-list">
      {shown.length===0?<p className="admin-empty">{tools.length===0?'Belum ada tools':'Tools tidak ditemukan'}</p>:shown.map(tool=>
       <button type="button" className={'admin-tool admin-tool-row'+(edit?.id===tool.id?' admin-tool-selected':'')} key={tool.id} onClick={()=>setEdit(tool)}>
        <span className="admin-person">
         <strong>{tool.name}</strong>
         <span className="admin-person-id">{tool.id}</span>
        </span>
        <span className="admin-tool-meta">
         <span className="admin-tool-access">{accessLabel[tool.access_policy]}</span>
         <span className={'admin-status'+(!tool.active||tool.maintenance?' admin-status-warning':'')}>
          {!tool.active?'Nonaktif':tool.maintenance?'Maintenance':'Aktif'}
         </span>
        </span>
       </button>
      )}
     </div>
    </section>
    {edit&&<form className="vision-glass admin-panel admin-editor" onSubmit={save}>
     <div className="admin-section-heading"><h2>Edit tool</h2><span className="admin-person-id">{edit.id}</span></div>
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
    <div className="admin-footer"><button className="admin-button-secondary" disabled={busy} onClick={logout}>Keluar</button></div>
   </>}
 </main>;
}
