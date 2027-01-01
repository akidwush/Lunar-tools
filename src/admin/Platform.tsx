import { LunarDateTime } from '../components/LunarDateTime';
import { LunarMediaPreview } from '../components/LunarMediaPreview';
import { LunarSelect, LunarOption } from '../components/LunarSelect';
import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {api} from '../auth/client';
import {dateText} from '../platform/client';
import type {Announcement,AuditEntry,Feedback,Listing,Overview,SettingsRow,SiteSettings} from '../platform/contracts';

export type PlatformPanel='overview'|'website'|'announcements'|'audit'|'feedback';
const formError=(error:unknown)=>error instanceof Error&&error.message==='PLATFORM_VERSION_CONFLICT'?'Data sudah berubah. Muat ulang sebelum menyimpan.':
 error instanceof Error&&error.message==='INVALID_PLATFORM_INPUT'?'Periksa kembali nilai dan tautan.':'Permintaan gagal. Coba lagi.';
const initial:SiteSettings={name:'',logo:'',favicon:'',banner:'',video:'',about:'',support:'',links:[],maintenance:false,maintenanceMessage:''};

function useResource<T>(path:string){
 const [result,setResult]=useState<{path:string;data?:T;error?:string}>();
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let live=true;
  api(path).then((data:T)=>{if(live)setResult({path,data})}).catch(()=>{if(live)setResult({path,error:'Gagal memuat data.'})});
  return()=>{live=false};
 },[path,attempt]);
 return {...(result?.path===path?result:null),reload:()=>{setResult(undefined);setAttempt(value=>value+1)}};
}
function Load({error,reload}:{error?:string;reload:()=>void}){
 return error?<div className="platform-stack"><p role="alert" className="admin-error">{error}</p><button type="button" onClick={reload}>Coba lagi</button></div>:<p role="status">Memuat…</p>;
}
function Card({children}:{children:ReactNode}){return <section className="vision-glass admin-panel platform-stack">{children}</section>}

function OverviewPanel(){
 const {data,error,reload}=useResource<Overview>('admin/overview');
 if(!data)return <Card><Load error={error} reload={reload}/></Card>;
 const groups=[
  ['Pengguna',[['Total akun',data.users.total],['VIP aktif',data.users.vipActive],['VIP kedaluwarsa',data.users.vipExpired],['Ditangguhkan',data.users.suspended]]],
  ['Katalog',[['Tool aktif',data.tools.active],['Tool nonaktif',data.tools.inactive],['Tool maintenance',data.tools.maintenance],['Kategori aktif',data.categories.active],['Kategori nonaktif',data.categories.inactive]]],
  ['Layanan',[['Database','Terhubung'],['Website',data.service.maintenance?'Maintenance':'Aktif']]],
 ] as const;
 return <div className="platform-stack">{groups.map(([title,rows])=><Card key={title}><h2>{title}</h2><dl className="platform-metrics">
  {rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{typeof value==='number'?value.toLocaleString('id-ID'):value}</dd></div>)}
 </dl></Card>)}</div>;
}

function Preview({config}:{config:SiteSettings}){
 return <section aria-label="Pratinjau website" className="platform-stack platform-preview">
  <h2>Pratinjau website</h2>
  <div className="platform-brand">{config.logo&&<img src={config.logo} width={40} height={40} referrerPolicy="no-referrer" alt=""/>}<strong>{config.name||'Lunartools.my.id'}</strong></div>
  {config.favicon&&<div className="platform-brand"><img src={config.favicon} width={24} height={24} referrerPolicy="no-referrer" alt="Pratinjau favicon"/>Favicon</div>}
  {config.video?<LunarMediaPreview key={config.video} src={config.video} poster={config.banner||undefined} label="Banner video" preload="none"/>:config.banner&&<img src={config.banner} referrerPolicy="no-referrer" alt="Banner"/>}
  {config.maintenance&&<p role="status">{config.maintenanceMessage||'Website sedang maintenance.'}</p>}
  {config.about&&<section><h3>About Developer</h3><p className="platform-copy">{config.about}</p></section>}
  {config.support&&<section><h3>Support Developer</h3><p className="platform-copy">{config.support}</p></section>}
  {config.links.length>0&&<ul className="platform-list">{config.links.map(({label,url},index)=><li key={index}>{label} · {url}</li>)}</ul>}
 </section>;
}
function WebsiteEditor({row,onReload}:{row:SettingsRow;onReload:()=>void}){
 const [version,setVersion]=useState(row.version);
 const [draft,setDraft]=useState<SiteSettings>({...initial,...row.config});
 const [preview,setPreview]=useState<SiteSettings>();
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [error,setError]=useState('');
 function change<K extends keyof SiteSettings>(key:K,value:SiteSettings[K]){
  setDraft(current=>({...current,[key]:value}));setPreview(undefined);setNotice('');setError('');
 }
 function showPreview(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  setError('');
  setNotice('');
  const urls=[draft.logo,draft.favicon,draft.banner,draft.video,...draft.links.map(link=>link.url)].filter((value):value is string=>Boolean(value));
  if(urls.some(value=>{
   try{const url=new URL(value);return url.protocol!=='https:'||!!url.username||!!url.password}catch{return true}
  })){
   setError('Gunakan URL HTTPS tanpa nama pengguna atau kata sandi.');
   return;
  }
  setPreview(draft);
 }
 async function save(){
  if(!preview||busy)return;
  setBusy(true);setError('');setNotice('');
  try{const response:{version:number}=await api('admin/website',{config:preview,version});setVersion(response.version);setPreview(undefined);setNotice('Pengaturan disimpan.')}
  catch(reason){setError(formError(reason))}
  finally{setBusy(false)}
 }
 return <Card>
  <form className="platform-stack" onSubmit={showPreview}>
   <fieldset disabled={busy} className="platform-stack">
    <legend>Identitas website</legend>
    {([['name','Nama website'],['logo','URL logo'],['favicon','URL favicon'],['banner','URL banner'],['video','URL video']] as const).map(([key,label])=><label key={key}>{label}
     <input type={key==='name'?'text':'url'} maxLength={key==='name'?80:500} value={draft[key]} onChange={event=>change(key,event.target.value)}/>
    </label>)}
   </fieldset>
   <fieldset disabled={busy} className="platform-stack">
    <legend>Konten publik</legend>
    {([['about','About Developer'],['support','Support Developer']] as const).map(([key,label])=><label key={key}>{label}
     <textarea rows={5} maxLength={4000} value={draft[key]} onChange={event=>change(key,event.target.value)}/>
    </label>)}
    {draft.links.map((link,index)=><div key={index} className="platform-stack">
     <label>Label tautan<input required maxLength={50} value={link.label} onChange={event=>change('links',draft.links.map((item,i)=>i===index?{...item,label:event.target.value}:item))}/></label>
     <label>URL resmi<input required type="url" maxLength={500} value={link.url} onChange={event=>change('links',draft.links.map((item,i)=>i===index?{...item,url:event.target.value}:item))}/></label>
     <button type="button" className="admin-button-secondary" onClick={()=>change('links',draft.links.filter((_,i)=>i!==index))}>Hapus tautan</button>
    </div>)}
    {draft.links.length<8&&<button type="button" className="admin-button-secondary" onClick={()=>change('links',[...draft.links,{label:'',url:''}])}>Tambah tautan resmi</button>}
   </fieldset>
   <fieldset disabled={busy} className="platform-stack">
    <legend>Akses website</legend>
    <label className="admin-toggle"><input type="checkbox" checked={draft.maintenance} onChange={event=>change('maintenance',event.target.checked)}/>Maintenance website</label>
    <label>Pesan maintenance<input maxLength={300} value={draft.maintenanceMessage} onChange={event=>change('maintenanceMessage',event.target.value)}/></label>
   </fieldset>
   <button disabled={busy}>Pratinjau</button>
  </form>
  {preview&&<><Preview config={preview}/><div className="admin-form-actions">
   <button type="button" disabled={busy} onClick={()=>void save()}>{busy?'Menyimpan…':'Simpan pengaturan'}</button>
   <button type="button" disabled={busy} className="admin-button-secondary" onClick={()=>setPreview(undefined)}>Kembali ke editor</button>
  </div></>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<div className="platform-stack"><p role="alert" className="admin-error">{error}</p><button type="button" className="admin-button-secondary" onClick={onReload}>Muat ulang pengaturan</button></div>}
 </Card>;
}
function WebsitePanel(){
 const {data,error,reload}=useResource<SettingsRow>('admin/website');
 return data?<WebsiteEditor row={data} onReload={reload}/>:<Card><Load error={error} reload={reload}/></Card>;
}
function Pagination({page,hasMore,change}:{page:number;hasMore:boolean;change:(page:number)=>void}){
 return <div className="admin-form-actions platform-pagination">
  <button type="button" className="admin-button-secondary" disabled={page===1} onClick={()=>change(page-1)}>Sebelumnya</button>
  <span>Halaman {page}</span>
  <button type="button" className="admin-button-secondary" disabled={!hasMore} onClick={()=>change(page+1)}>Selanjutnya</button>
 </div>;
}
const localTime=(value:string)=>{
 const date=new Date(value);
 return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
};
const announcementStatus={draft:'Draf',active:'Aktif',archived:'Arsip'};
function Announcements(){
 const [page,setPage]=useState(1);
 const {data,error,reload}=useResource<Listing<Announcement>>('admin/announcements?page='+page);
 const [editing,setEditing]=useState<Announcement|null|undefined>();
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [failure,setFailure]=useState('');
 function edit(value:Announcement|null|undefined){setEditing(value);setNotice('');setFailure('')}
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=new FormData(event.currentTarget);
  setBusy(true);setFailure('');
  try{
   await api('admin/announcements',{id:editing?.id??null,version:editing?.version??0,title:form.get('title'),body:form.get('body'),status:form.get('status'),
    starts_at:new Date(String(form.get('start'))).toISOString(),ends_at:form.get('end')?new Date(String(form.get('end'))).toISOString():null});
   setEditing(undefined);setNotice('Pengumuman disimpan.');setPage(1);reload();
  }catch(reason){setFailure(formError(reason))}finally{setBusy(false)}
 }
 return <Card>
  <button type="button" disabled={busy} className="admin-button-secondary" onClick={()=>edit(null)}>Buat pengumuman</button>
  {editing!==undefined&&<form key={editing?.id??'new'} onSubmit={save} className="platform-stack platform-preview">
   <label>Judul<input name="title" required maxLength={120} defaultValue={editing?.title}/></label>
   <label>Isi pengumuman<textarea name="body" required maxLength={3000} rows={4} defaultValue={editing?.body}/></label>
   <label>Status<LunarSelect name="status" defaultValue={editing?.status??'draft'}>{Object.entries(announcementStatus).map(([key,label])=><LunarOption key={key} value={key}>{label}</LunarOption>)}</LunarSelect></label>
   <div className="admin-form-grid"><label>Mulai (waktu lokal)<LunarDateTime name="start" required defaultValue={localTime(editing?.starts_at??new Date().toISOString())}/></label>
    <label>Berakhir (opsional)<LunarDateTime name="end" defaultValue={editing?.ends_at?localTime(editing.ends_at):undefined}/></label></div>
   <div className="admin-form-actions"><button disabled={busy}>Simpan pengumuman</button><button type="button" className="admin-button-secondary" disabled={busy} onClick={()=>edit(undefined)}>Batal</button></div>
  </form>}
  {notice&&<p role="status">{notice}</p>}
  {failure&&<p role="alert" className="admin-error">{failure}</p>}
  {!data?<Load error={error} reload={reload}/>:<>
   {data.items.length?<ul className="platform-list">{data.items.map(item=><li key={item.id}><button type="button" disabled={busy} className="admin-button-secondary" onClick={()=>edit(item)}>
    {item.title} · {item.status==='active'?(Date.parse(item.starts_at)>Date.now()?'Terjadwal':item.ends_at&&Date.parse(item.ends_at)<=Date.now()?'Berakhir':'Aktif'):announcementStatus[item.status]}
   </button><time dateTime={item.starts_at}>{dateText(item.starts_at)}</time></li>)}</ul>:<p>Belum ada pengumuman.</p>}
   <Pagination page={page} hasMore={data.hasMore} change={setPage}/>
  </>}
 </Card>;
}
const feedbackStatus={new:'Baru',reviewing:'Ditinjau',resolved:'Selesai'};
function FeedbackPanel(){
 const [page,setPage]=useState(1);
 const [filter,setFilter]=useState('');
 const {data,error,reload}=useResource<Listing<Feedback>>('admin/feedback?page='+page+(filter?'&status='+filter:''));
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [failure,setFailure]=useState('');
 async function review(id:string,version:number,event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;
  const value=new FormData(event.currentTarget).get('status');
  setBusy(true);setFailure('');setNotice('');
  try{await api('admin/feedback',{id,version,status:value});setNotice('Status laporan disimpan.');reload()}
  catch(reason){setFailure(formError(reason))}
  finally{setBusy(false)}
 }
 return <Card>
  <label>Filter status<LunarSelect value={filter} onValueChange={selectedValue => {setFilter(selectedValue);setPage(1)}}>
   <LunarOption value="">Semua status</LunarOption>{Object.entries(feedbackStatus).map(([key,label])=><LunarOption key={key} value={key}>{label}</LunarOption>)}
  </LunarSelect></label>
  {notice&&<p role="status">{notice}</p>}{failure&&<p role="alert" className="admin-error">{failure}</p>}
  {!data?<Load error={error} reload={reload}/>:<>
   {data.items.length?<ul className="platform-list">{data.items.map(item=><li key={item.id}>
    <strong>{item.kind==='bug'?'Laporan bug':'Masukan'}</strong><time dateTime={item.created_at}>{dateText(item.created_at)}</time>
    <p className="platform-copy">{item.message}</p>
    <form className="platform-inline" key={item.version} onSubmit={event=>void review(item.id,item.version,event)}>
     <label>Status laporan<LunarSelect name="status" defaultValue={item.status}>{Object.entries(feedbackStatus).map(([key,label])=><LunarOption key={key} value={key}>{label}</LunarOption>)}</LunarSelect></label>
     <button disabled={busy}>Simpan status</button>
    </form>
   </li>)}</ul>:<p>Belum ada laporan.</p>}
   <Pagination page={page} hasMore={data.hasMore} change={setPage}/>
  </>}
 </Card>;
}
const auditLabels:Record<string,string>={'user.manage':'Perubahan pengguna','tool.save':'Penyimpanan tool','category.save':'Penyimpanan kategori',
 'catalog.sync.insert':'Registrasi katalog','website.save':'Penyimpanan website','announcement.save':'Penyimpanan pengumuman','feedback.review':'Perubahan laporan'};
function Audit(){
 const [page,setPage]=useState(1);
 const [filter,setFilter]=useState('');
 const {data,error,reload}=useResource<Listing<AuditEntry>&{actions:string[]}>('admin/audit?page='+page+(filter?'&action='+encodeURIComponent(filter):''));
 return <Card>
  <label>Filter aktivitas<LunarSelect value={filter} onValueChange={selectedValue => {setFilter(selectedValue);setPage(1)}}>
   <LunarOption value="">Semua aktivitas</LunarOption>{Object.entries(auditLabels).map(([key,label])=><LunarOption key={key} value={key}>{label}</LunarOption>)}
  </LunarSelect></label>
  {!data?<Load error={error} reload={reload}/>:<>
   {data.items.length?<ul className="platform-list">{data.items.map(item=><li key={item.id}>
    <strong>{auditLabels[item.action]??'Aktivitas lain'}</strong><time dateTime={item.created_at}>{dateText(item.created_at)}</time>
    <p>{item.entity_id}</p>{item.actor&&<small>Oleh {item.actor}</small>}
   </li>)}</ul>:<p>Belum ada aktivitas.</p>}
   <Pagination page={page} hasMore={data.hasMore} change={setPage}/>
  </>}
 </Card>;
}
export default function Platform({panel}:{panel:PlatformPanel}){
 switch(panel){
  case 'overview':return <OverviewPanel/>;
  case 'website':return <WebsitePanel/>;
  case 'announcements':return <Announcements/>;
  case 'audit':return <Audit/>;
  case 'feedback':return <FeedbackPanel/>;
 }
}
