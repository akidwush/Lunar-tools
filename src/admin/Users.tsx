import {useEffect,useState,type FormEvent} from 'react';
import {Search} from 'lucide-react';
import {api} from '../auth/client';

type User={
 id:string;email:string|null;role:string;authority:'admin'|'super_admin'|null;
 suspended:boolean;vvip_until:string|null;
};
type Actor={authority:string|null;user:{id:string}};
type UsersResponse={users:User[];has_more:boolean};

function membership(user:User):'Member'|'VIP'{
 return user.authority||user.vvip_until&&Date.parse(user.vvip_until)>Date.now()?'VIP':'Member';
}

export default function Users(){
 const [users,setUsers]=useState<User[]>([]);
 const [page,setPage]=useState(1);
 const [query,setQuery]=useState('');
 const [actor,setActor]=useState<Actor|null>(null);
 const [edit,setEdit]=useState<User|null>(null);
 const [hasMore,setHasMore]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [revision,setRevision]=useState(0);

 useEffect(()=>{
  let cancelled=false;
  setLoading(true);
  setError('');
  const timer=setTimeout(()=>{
   Promise.all([api('session'),api('admin/users?page='+page+'&q='+encodeURIComponent(query.trim()))])
    .then(([session,response]:[Actor,UsersResponse])=>{
     if(cancelled)return;
     setActor(session);setUsers(response.users);setHasMore(response.has_more);
    })
    .catch((reason:unknown)=>{
     if(cancelled)return;
     setUsers([]);setHasMore(false);
     setError(reason instanceof Error?reason.message:'Gagal memuat pengguna');
    })
    .finally(()=>{if(!cancelled)setLoading(false)});
  },query?250:0);
  return()=>{cancelled=true;clearTimeout(timer)};
 },[page,query,revision]);

 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!edit||edit.authority)return;
  setBusy(true);setError('');
  try{
   await api('admin/users',{id:edit.id,suspended:edit.suspended,vvip_until:edit.vvip_until,authority:null});
   setEdit(null);setRevision(value=>value+1);
  }catch(reason){
   setError(reason instanceof Error?reason.message:'Gagal menyimpan pengguna');
  }finally{setBusy(false)}
 }

 return <section className="vision-glass admin-panel" aria-labelledby="admin-users-title">
  <div className="admin-section-heading"><h2 id="admin-users-title">Management Pengguna</h2></div>
  {error&&<p className="admin-error" role="alert">{error}</p>}
  {edit?<form className="admin-editor" onSubmit={event=>void save(event)}>
   <div className="admin-person">
    <strong className="admin-person-email">{edit.email||'Email tidak tersedia'}</strong>
    <span className="admin-person-id">{edit.id}</span>
   </div>
   <p className="admin-membership">Membership: {membership(edit)}</p>
   <label className="admin-toggle"><input type="checkbox" checked={edit.suspended} onChange={event=>setEdit({...edit,suspended:event.target.checked})}/>Suspend pengguna</label>
   <label>VIP sampai (UTC)<input type="datetime-local" value={edit.vvip_until?new Date(edit.vvip_until).toISOString().slice(0,16):''} onChange={event=>setEdit({...edit,vvip_until:event.target.value?new Date(event.target.value+'Z').toISOString():null})}/></label>
   <div className="admin-form-actions">
    <button type="submit" disabled={busy}>{busy?'Menyimpan...':'Simpan perubahan'}</button>
    <button type="button" className="admin-button-secondary" onClick={()=>setEdit(null)} disabled={busy}>Batal</button>
   </div>
  </form>:<>
   <label className="admin-search">
    <Search size={18} aria-hidden="true"/>
    <span className="admin-visually-hidden">Cari pengguna</span>
    <input type="search" placeholder="Cari email atau ID Supabase" value={query} onChange={event=>{setLoading(true);setQuery(event.target.value);setPage(1)}}/>
   </label>
   <div className="admin-user-list" aria-busy={loading}>
    {loading?<p className="admin-empty">Memuat pengguna...</p>:users.length===0?<p className="admin-empty">{query?'Pengguna tidak ditemukan':'Belum ada pengguna'}</p>:users.map(user=>{
     const protectedAccount=user.id===actor?.user.id||Boolean(user.authority);
     return <button className="admin-tool admin-user-row" key={user.id} disabled={protectedAccount} onClick={()=>setEdit(user)} title={protectedAccount?'Akun admin dilindungi':undefined}>
      <span className="admin-person"><strong className="admin-person-email">{user.email||'Email tidak tersedia'}</strong><span className="admin-person-id">{user.id}</span></span>
      <span className="admin-user-meta"><span className="admin-membership">{membership(user)}</span><span className={user.suspended?'admin-status admin-status-warning':'admin-status'}>{user.suspended?'Suspend':'Aktif'}</span></span>
     </button>;
    })}
   </div>
   <div className="admin-pagination">
    <button type="button" className="admin-button-secondary" disabled={page===1||loading} onClick={()=>setPage(value=>value-1)}>Sebelumnya</button>
    <span aria-label={'Halaman '+page}>{page}</span>
    <button type="button" className="admin-button-secondary" disabled={!hasMore||loading} onClick={()=>setPage(value=>value+1)}>Berikutnya</button>
   </div>
  </>}
 </section>;
}
