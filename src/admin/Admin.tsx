import {useEffect,useState,type FormEvent} from 'react';
import {LayoutDashboard,UsersRound,Layers3,Boxes,Menu,X,ExternalLink,LogOut,Plus,Search,ArrowLeft,Check,RefreshCcw} from 'lucide-react';
import Categories,{type Category} from './Categories';
import {api} from '../auth/client';
import Users from './Users';

type Tool={id:string;name:string;category_id:string;access_policy:'guest'|'member'|'vvip';active:boolean;sort_order:number;version:number;maintenance:boolean;maintenance_message:string};
type Section='overview'|'users'|'categories'|'tools';
const sections:{id:Section;label:string;Icon:typeof LayoutDashboard}[]=[
 {id:'overview',label:'Ringkasan',Icon:LayoutDashboard},
 {id:'users',label:'Pengguna',Icon:UsersRound},
 {id:'categories',label:'Kategori',Icon:Layers3},
 {id:'tools',label:'Tools',Icon:Boxes}
];
const policyName=(p:Tool['access_policy'])=>p==='vvip'?'VIP':p==='member'?'Member':'Publik';

export default function Admin(){
 const [status,setStatus]=useState<'loading'|'login'|'denied'|'ready'|'error'>('loading');
 const [section,setSection]=useState<Section>('overview'),[drawer,setDrawer]=useState(false);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [tools,setTools]=useState<Tool[]>([]),[cats,setCats]=useState<Category[]>([]),[edit,setEdit]=useState<Tool|null>(null);
 const [implementations,setImplementations]=useState<{id:string;name:string}[]>([]);
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all');
 const available=implementations.filter(t=>!tools.some(row=>row.id===t.id));
 const visible=tools.filter(t=>(filter==='all'||t.category_id===filter)&&t.name.toLocaleLowerCase('id-ID').includes(query.toLocaleLowerCase('id-ID')));
 const active=tools.filter(t=>t.active&&!t.maintenance).length;
 const maintenance=tools.filter(t=>t.maintenance).length;
 async function load(){
  const s=await api('session');
  if(!s.admin){setStatus(s.user?'denied':'login');return;}
  const c=await api('admin/catalog');
  setTools(c.tools);setCats(c.categories);setImplementations(c.implementations);setStatus('ready');setError('');
 }
 useEffect(()=>{
  document.title='Lunar Control';
  const meta=document.createElement('meta');meta.name='robots';meta.content='noindex,nofollow';document.head.append(meta);
  void load().catch(e=>{setError(e instanceof Error?e.message:'Gagal memuat dashboard');setStatus('error')});
  return()=>meta.remove();
 },[]);
 useEffect(()=>{if(!drawer)return;function key(e:KeyboardEvent){if(e.key==='Escape')setDrawer(false)}document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[drawer]);
 async function action(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(e){setError(e instanceof Error?e.message:'Gagal')}finally{setBusy(false)}}
 function login(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);void action(async()=>{await api('auth/login',{email:f.get('email'),password:f.get('password')});await load()})}
 function createTool(){
  if(!available.length||!cats.length)return;
  const category=cats.find(c=>c.active)?.id||cats[0].id;
  setEdit({id:available[0].id,name:available[0].name,category_id:category,access_policy:'member',active:false,sort_order:0,version:0,maintenance:false,maintenance_message:''});
 }
 function switchSection(id:Section){setSection(id);setEdit(null);setDrawer(false);setError('')}
 const title=sections.find(item=>item.id===section)?.label||'Ringkasan';
 if(status!=='ready')return <main className="admin-core admin-gate"><div className="admin-gate-top"><span className="admin-wordmark">Lunar<span>control</span></span><a href="/">Website <ExternalLink size={15}/></a></div>{error&&<p className="admin-error" role="alert">{error}</p>}{status==='loading'?<p className="admin-gate-message">Memeriksa sesi…</p>:status==='error'?<section className="admin-gate-card"><h1>Dashboard tidak tersedia</h1><button type="button" onClick={()=>{setStatus('loading');void load().catch(e=>{setError(e instanceof Error?e.message:'Gagal memuat');setStatus('error')})}}>Coba lagi</button></section>:status==='login'?<form className="admin-gate-card" onSubmit={login}><h1>Masuk admin</h1><label>Email<input name="email" type="email" required autoComplete="username"/></label><label>Password<input name="password" type="password" required autoComplete="current-password"/></label><button className="admin-primary" disabled={busy}>Masuk</button></form>:<section className="admin-gate-card"><h1>Akses tidak tersedia</h1><p>Akun bukan admin aktif.</p><button disabled={busy} onClick={()=>void action(async()=>{await api('auth/logout',{});setStatus('login')})}>Keluar</button></section>}</main>;
 return <div className="admin-core admin-workspace">
  {drawer&&<button className="admin-drawer-backdrop" aria-label="Tutup navigasi" onClick={()=>setDrawer(false)}/>}
  <aside className={'admin-sidebar'+(drawer?' is-open':'')} aria-label="Navigasi admin">
   <div className="admin-sidebar-top"><span className="admin-wordmark">Lunar<span>control</span></span><button type="button" className="admin-drawer-close" aria-label="Tutup menu" onClick={()=>setDrawer(false)}><X size={20}/></button></div>
   <nav className="admin-navigation" aria-label="Menu utama">{sections.map(({id,label,Icon})=><button key={id} type="button" aria-current={section===id?'page':undefined} className={'admin-nav-link'+(section===id?' is-selected':'')} onClick={()=>switchSection(id)}><Icon size={19} strokeWidth={1.8}/><span>{label}</span></button>)}</nav>
   <div className="admin-sidebar-foot"><a href="/"><ExternalLink size={17}/> Website</a><button disabled={busy} onClick={()=>void action(async()=>{await api('auth/logout',{});setTools([]);setEdit(null);setStatus('login')})}><LogOut size={17}/> Keluar</button></div>
  </aside>
  <div className="admin-main">
   <header className="admin-topbar"><div className="admin-topbar-leading"><button type="button" className="admin-menu-toggle" onClick={()=>setDrawer(true)} aria-label="Buka navigasi" aria-expanded={drawer}><Menu size={22}/></button><div><span className="admin-context">Lunar Control</span><h1>{edit?'Edit tool':title}</h1></div></div><div className="admin-topbar-actions"><button className="admin-ghost" type="button" aria-label="Muat ulang data" disabled={busy} onClick={()=>void action(load)}><RefreshCcw size={18}/></button><a className="admin-site-link" href="/">Website <ExternalLink size={16}/></a></div></header>
   <div className="admin-content">{error&&<p role="alert" className="admin-error">{error}</p>}
    {section==='overview'&&<><div className="admin-summary"><article><span>Tools terdaftar</span><strong>{tools.length}</strong></article><article><span>Tools aktif</span><strong>{active}</strong></article><article><span>Kategori</span><strong>{cats.length}</strong></article><article><span>Maintenance</span><strong>{maintenance}</strong></article></div><div className="admin-overview-grid"><section className="admin-surface"><div className="admin-section-head"><h2>Katalog tools</h2><button className="admin-text-action" onClick={()=>switchSection('tools')}>Lihat semua</button></div>{tools.length?<div className="admin-records">{tools.slice(0,6).map(t=><button type="button" className="admin-record" key={t.id} onClick={()=>{setSection('tools');setEdit(t)}}><span className="admin-record-title">{t.name}<small>{cats.find(c=>c.id===t.category_id)?.name||t.category_id}</small></span><span className={'admin-status '+(t.maintenance?'is-maintenance':t.active?'is-active':'')}>{t.maintenance?'Maintenance':t.active?'Aktif':'Nonaktif'}</span></button>)}</div>:<p className="admin-empty">Belum ada tools.</p>}</section><section className="admin-surface"><div className="admin-section-head"><h2>Kategori</h2><button className="admin-text-action" onClick={()=>switchSection('categories')}>Kelola</button></div><div className="admin-records">{cats.map(c=><div className="admin-record" key={c.id}><span className="admin-record-title">{c.name}<small>{tools.filter(t=>t.category_id===c.id).length} tools</small></span><span className={'admin-status '+(c.active?'is-active':'')}>{c.active?'Aktif':'Nonaktif'}</span></div>)}</div></section></div></>}
    {section==='users'&&<Users/>}
    {section==='categories'&&<Categories categories={cats} onSaved={load}/>}
    {section==='tools'&&<section className="admin-surface admin-tools-section"><div className="admin-section-head"><div><h2>Manajemen tools</h2><p>{tools.length} tools terdaftar</p></div>{!edit&&<button className="admin-primary" disabled={busy||!available.length||!cats.length} onClick={createTool}><Plus size={17}/>Tambah tool</button>}</div>
     {edit?<form className="admin-editor" onSubmit={e=>{e.preventDefault();void action(async()=>{await api('admin/tools',edit);setEdit(null);await load()})}}><div className="admin-editor-head"><button type="button" className="admin-text-action" onClick={()=>setEdit(null)}><ArrowLeft size={17}/> Kembali</button><span className="admin-status">{edit.version?'Terdaftar':'Baru'}</span></div><div className="admin-form-grid"><label>ID<select required disabled={edit.version>0} value={edit.id} onChange={e=>{const selected=available.find(t=>t.id===e.target.value);if(selected)setEdit({...edit,id:selected.id,name:selected.name})}}>{(edit.version>0?[edit]:available).map(t=><option key={t.id} value={t.id}>{t.id}</option>)}</select></label><label>Nama<input required maxLength={80} value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})}/></label><label>Kategori<select required value={edit.category_id} onChange={e=>setEdit({...edit,category_id:e.target.value})}>{cats.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Akses<select value={edit.access_policy} onChange={e=>setEdit({...edit,access_policy:e.target.value as Tool['access_policy']})}><option value="guest">Publik</option><option value="member">Member</option><option value="vvip">VIP</option></select></label><label>Urutan<input type="number" required value={edit.sort_order} onChange={e=>setEdit({...edit,sort_order:Number(e.target.value)})}/></label></div><div className="admin-options"><label><span>Aktif</span><input type="checkbox" checked={edit.active} onChange={e=>setEdit({...edit,active:e.target.checked})}/></label><label><span>Maintenance</span><input type="checkbox" checked={edit.maintenance} onChange={e=>setEdit({...edit,maintenance:e.target.checked})}/></label></div><label>Pesan maintenance<input maxLength={300} value={edit.maintenance_message} onChange={e=>setEdit({...edit,maintenance_message:e.target.value})}/></label><div className="admin-form-actions"><button className="admin-primary" disabled={busy}><Check size={17}/>Simpan perubahan</button><button type="button" className="admin-secondary" onClick={()=>setEdit(null)}>Batal</button></div></form>:<><div className="admin-filters"><label className="admin-search"><Search size={18}/><input aria-label="Cari tools" placeholder="Cari tools" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Filter kategori" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua kategori</option>{cats.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div><div className="admin-records">{visible.length?visible.map(t=><button className="admin-record" key={t.id} onClick={()=>setEdit(t)}><span className="admin-record-title">{t.name}<small>{cats.find(c=>c.id===t.category_id)?.name||t.category_id} · {policyName(t.access_policy)}</small></span><span className={'admin-status '+(t.maintenance?'is-maintenance':t.active?'is-active':'')}>{t.maintenance?'Maintenance':t.active?'Aktif':'Nonaktif'}</span></button>):<p className="admin-empty">{tools.length?'Tidak ada hasil.':'Belum ada tools.'}</p>}</div></>}
    </section>}
   </div>
  </div>
 </div>;
}
