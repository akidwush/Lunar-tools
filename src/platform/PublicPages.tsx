import {useEffect,useState,type FormEvent} from 'react';
import {api} from '../auth/client';
import type {Catalog} from '../public/catalog';
import {dateText,type Website} from './client';
import {clearDownloads,isAnnouncementRead,markAnnouncementRead,removeDownload,useLibrary} from './library';

export function SitePage({kind,data,state}:{kind:'about'|'support'|'announcements';data:Website;state:string}){
 const {announcementReads}=useLibrary();
 const text=kind==='about'?data.settings.about:data.settings.support;
 return <section className="route-card vision-glass platform-stack">
  {state==='loading'?<p role="status">Memuat…</p>:state==='error'?<p role="alert">Gagal memuat halaman.</p>:
   kind==='announcements'?(data.announcements.length?<><p role="status">{data.announcements.filter(item=>!isAnnouncementRead(item,announcementReads)).length} belum dibaca</p>
   <ul className="platform-list">{data.announcements.map(item=>{
    const read=isAnnouncementRead(item,announcementReads);
    return <li key={item.id}>
     <h2>{item.title}</h2><time dateTime={item.starts_at}>{dateText(item.starts_at)}</time><p className="platform-copy">{item.body}</p>
     <button type="button" className="route-item vision-glass platform-entry-action" aria-disabled={read}
      aria-label={(read?'Sudah dibaca: ':'Tandai dibaca: ')+item.title}
      onClick={()=>{if(!read)markAnnouncementRead(item)}}>{read?'Sudah dibaca':'Tandai dibaca'}</button>
    </li>;
   })}</ul></>:<p>Belum ada pengumuman aktif.</p>):<>
    {text?<p className="platform-copy">{text}</p>:<p>Informasi belum dipublikasikan.</p>}
    {!!data.settings.links?.length&&<nav className="platform-stack" aria-label="Tautan resmi">{data.settings.links.map(({label,url},index)=><a key={index} className="route-item vision-glass" href={url} target="_blank" rel="noopener noreferrer">{label}</a>)}</nav>}
   </>}
 </section>;
}

export function Profile({compact=false}:{compact?:boolean}={}){
 const [session,setSession]=useState<{role:string;user:{email?:string}|null;profile?:{suspended:boolean;vvip_until:string|null}}>();
 const [error,setError]=useState(false);
 useEffect(()=>{let live=true;void api('session').then(value=>{if(live)setSession(value)}).catch(()=>{if(live)setError(true)});return()=>{live=false}},[]);
 if(compact)return <p className="launcher-profile-email">{error?'Gagal memuat profil.':!session?'Memuat profil…':session.user?.email??'Email tidak tersedia'}</p>;
 return <section className="route-card vision-glass platform-stack">
  {error?<p role="alert">Gagal memuat profil.</p>:!session?<p role="status">Memuat…</p>:!session.user?<a className="route-item vision-glass" href="/login">Masuk</a>:
   <dl className="platform-stack">
    <div><dt>Email</dt><dd>{session.user.email??'Tidak tersedia'}</dd></div>
    <div><dt>Keanggotaan</dt><dd>{session.role==='suspended'?'Akun ditangguhkan':session.role==='vvip'?'VIP':'Member'}</dd></div>
    {session.profile?.vvip_until&&<div><dt>{Date.parse(session.profile.vvip_until)<=Date.now()?'VIP berakhir':'VIP berlaku sampai'}</dt><dd>{dateText(session.profile.vvip_until)}</dd></div>}
   </dl>}
 </section>;
}

export function PublicFeedback(){
 const [status,setStatus]=useState<'idle'|'sending'|'sent'|'error'|'limited'>('idle');
 async function send(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=event.currentTarget;
  const input=new FormData(form);
  setStatus('sending');
  try{await api('feedback',{kind:input.get('kind'),message:input.get('message')});form.reset();setStatus('sent')}
  catch(error){setStatus(error instanceof Error&&error.message==='RATE_LIMITED'?'limited':'error')}
 }
 return <form className="route-card vision-glass platform-stack" onSubmit={send}>
  <label>Jenis<select name="kind"><option value="feedback">Masukan</option><option value="bug">Laporan bug</option></select></label>
  <label>Pesan<textarea required minLength={10} maxLength={2000} name="message" rows={6}/></label>
  <button className="route-item vision-glass" disabled={status==='sending'}>{status==='sending'?'Mengirim…':'Kirim laporan'}</button>
  {status==='sent'&&<p role="status">Laporan diterima.</p>}
  {status==='limited'&&<p role="alert">Batas pengiriman tercapai. Coba lagi nanti.</p>}
  {status==='error'&&<p role="alert">Gagal mengirim laporan.</p>}
 </form>;
}

export function Library({history,catalog}:{history:boolean;catalog:Catalog|null}){
 const data=useLibrary();
 const names=new Map(catalog?.tools.map(tool=>[tool.id,tool.name])??[]);
 return <section className="route-card vision-glass platform-stack">
  {history? data.downloads.length?<><ul className="platform-list">{data.downloads.map(({id,tool,name,at})=><li key={id}>
   <strong>{name}</strong><p>{names.get(tool)??tool} · {dateText(new Date(at).toISOString())}</p>
   <button type="button" className="route-item vision-glass platform-entry-action" aria-label={'Hapus dari riwayat: '+name} onClick={()=>removeDownload(id)}>Hapus</button>
  </li>)}</ul><button className="route-item vision-glass" type="button" onClick={()=>clearDownloads()}>Bersihkan riwayat</button></>:<p>Belum ada unduhan yang dimulai dari browser ini.</p>:
   ([['Favorit',data.favorites],['Terakhir digunakan',data.recent]] as const).map(([label,ids])=><section key={label} className="platform-stack">
    <h2>{label}</h2>
    {ids.some(id=>names.has(id))?<ul className="platform-list">{ids.filter(id=>names.has(id)).map(id=><li key={id}><a className="route-item vision-glass" href={'#/tools/'+id}>{names.get(id)}</a></li>)}</ul>:<p>Belum ada tool.</p>}
   </section>)}
 </section>;
}
