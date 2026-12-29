import {useState,type FormEvent} from 'react';
import {isImplementedTool} from '../../server/tools/manifest';
import {api} from './client';
import './account.css';
const messages:Record<string,string>={INVALID_REGISTRATION:'Gunakan email valid dan password minimal 12 karakter.',INVALID_CREDENTIALS:'Email atau password tidak valid.',UPSTREAM_REJECTED:'Permintaan ditolak. Periksa email dan password.',SIGNUP_SESSION_UNAVAILABLE:'Pendaftaran belum dapat memberikan sesi. Hubungi admin.',API_RESPONSE_INVALID:'Server tidak tersedia. Coba lagi.',ORIGIN_REJECTED:'Alamat aplikasi belum dikonfigurasi.',SERVICE_UNAVAILABLE:'Server tidak tersedia. Coba lagi.'};
export default function Auth(){
 const [mode,setMode]=useState<'login'|'register'>('login'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[visible,setVisible]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;setBusy(true);setMessage('');
  const f=new FormData(e.currentTarget);
  try{
   await api('auth/'+mode,{email:String(f.get('email')||'').trim(),password:f.get('password')});
   const toolId=new URLSearchParams(location.search).get('tool');
   location.assign(toolId&&isImplementedTool(toolId)?'/#/tools/'+toolId:'/');
  }
  catch(e){setMessage(e instanceof Error?messages[e.message]||'Permintaan gagal. Coba lagi.':'Permintaan gagal. Coba lagi.');}
  finally{setBusy(false);}
 }
 return <main className="account-shell"><header className="account-header"><a href="/">Lunar<span>tools</span></a><a href="/">Kembali</a></header><section className="account-content"><h1>{mode==='login'?'Masuk':'Buat akun'}</h1><nav className="account-tabs" aria-label="Mode akun">{(['login','register'] as const).map(m=><button key={m} type="button" aria-pressed={mode===m} disabled={busy} onClick={()=>{setMode(m);setMessage('');setVisible(false)}}>{m==='login'?'Masuk':'Daftar'}</button>)}</nav><form onSubmit={submit}><label htmlFor="account-email">Email</label><input id="account-email" name="email" type="email" required autoComplete="email" maxLength={254} disabled={busy}/><label htmlFor="account-password">Password</label><div className="account-password"><input id="account-password" name="password" type={visible?'text':'password'} required minLength={mode==='login'?1:12} maxLength={128} autoComplete={mode==='login'?'current-password':'new-password'} disabled={busy}/><button type="button" onClick={()=>setVisible(v=>!v)} aria-pressed={visible}>{visible?'Sembunyikan':'Lihat'}</button></div>{mode==='register'&&<small>Minimal 12 karakter</small>}{message&&<p role="alert">{message}</p>}<button className="account-submit" disabled={busy}>{busy?'Memproses…':mode==='login'?'Masuk':'Buat akun'}</button></form></section></main>;
}
