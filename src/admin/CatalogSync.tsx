import {useRef,useState} from 'react';
import {api} from '../auth/client';
import type {Category} from './Categories';

type Approval={fingerprint:string;expiresAt:number;confirmation:string};
type Plan={
 registrations:{id:string;name:string;category_id:string;access_policy:'member';active:false}[];
 blockers:string[];
 approval:Approval|null;
};
const resultLabels={
 inserted:'Terdaftar',
 present:'Sudah ada',
 failed:'Gagal',
 uncertain:'Perlu dicek',
 not_attempted:'Belum dicoba',
};
type Result={id:string;status:keyof typeof resultLabels};
type View=
 |{kind:'loading'|'saving'}
 |{kind:'plan';plan:Plan}
 |{kind:'result';results:Result[];reloadFailed:boolean}
 |{kind:'error';message:string};

export default function CatalogSync({categories,onSynced}:{categories:Category[];onSynced:()=>Promise<void>}){
 const dialog=useRef<HTMLDialogElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const [view,setView]=useState<View>({kind:'loading'});
 const busy=view.kind==='loading'||view.kind==='saving';

 async function preview(){
  setView({kind:'loading'});
  if(!dialog.current?.open)dialog.current?.showModal();
  try{
   const plan:Plan=await api('admin/catalog-sync');
   setView({kind:'plan',plan});
  }catch{
   setView({kind:'error',message:'Gagal memuat rencana. Coba lagi.'});
  }
 }

 async function confirm(approval:Approval){
  setView({kind:'saving'});
  try{
   const {results}:{results:Result[]}=await api('admin/catalog-sync',approval);
   let reloadFailed=false;
   try{await onSynced();}catch{reloadFailed=true;}
   setView({kind:'result',results,reloadFailed});
  }catch(error){
   setView({kind:'error',message:error instanceof Error&&error.message==='CATALOG_PLAN_STALE'
    ?'Rencana sudah berubah atau kedaluwarsa. Muat ulang rencana.'
    :'Hasil sinkronisasi belum dapat dipastikan. Muat ulang rencana.'});
  }
 }

 return <>
  <button ref={trigger} type="button" className="admin-button-secondary" onClick={()=>void preview()}>Sinkronkan Tool</button>
  <dialog className="admin-sync-dialog" ref={dialog} aria-labelledby="admin-sync-title" aria-busy={busy}
   onClose={()=>trigger.current?.focus()} onCancel={event=>{if(busy)event.preventDefault();}}>
   <h2 id="admin-sync-title">Sinkronkan Tool</h2>
   <div className="admin-sync-content" role="region" aria-label="Rincian sinkronisasi" tabIndex={busy?-1:0}>
    {busy&&<p role="status">{view.kind==='saving'?'Mendaftarkan tool…':'Memuat rencana…'}</p>}
    {view.kind==='error'&&<p className="admin-error" role="alert">{view.message}</p>}
    {view.kind==='plan'&&<>
     <p role="status">{view.plan.registrations.length?view.plan.registrations.length+' tool belum terdaftar':'Semua tool sudah terdaftar.'}</p>
     {!!view.plan.blockers.length&&<ul className="admin-sync-list" aria-label="Penghambat sinkronisasi">{view.plan.blockers.map((blocker,index)=>
      <li key={index} className="admin-error">{blocker}</li>)}</ul>}
     <ul className="admin-sync-list" aria-label="Rencana registrasi">{view.plan.registrations.map(row=>
      <li key={row.id}>
       <span className="admin-person"><strong>{row.name}</strong><span className="admin-person-id">{row.id}</span></span>
       <span className="admin-sync-meta">
        <span>{categories.find(category=>category.id===row.category_id)?.name??row.category_id} · Member</span>
        <span className="admin-status admin-status-warning">Nonaktif</span>
       </span>
      </li>)}</ul>
    </>}
    {view.kind==='result'&&<>
     <p role="status">{view.results.filter(row=>row.status==='inserted').length} tool terdaftar.</p>
     {view.reloadFailed&&<p role="alert">Muat ulang halaman untuk melihat katalog terbaru.</p>}
     <ul className="admin-sync-list" aria-label="Hasil sinkronisasi">{view.results.map(row=>
      <li key={row.id}><span className="admin-person-id">{row.id}</span><span className="admin-status">{resultLabels[row.status]}</span></li>)}</ul>
    </>}
   </div>
   <div className="admin-sync-actions">
    <button type="button" className="admin-button-secondary" disabled={busy} onClick={()=>dialog.current?.close()}>
     {view.kind==='plan'?'Batal':'Tutup'}
    </button>
    {view.kind==='plan'&&view.plan.approval&&
     <button type="button" onClick={()=>{if(view.plan.approval)void confirm(view.plan.approval);}}>
      Daftarkan {view.plan.registrations.length} tool nonaktif
     </button>}
    {(view.kind==='error'||view.kind==='result'&&view.results.some(row=>row.status==='failed'||row.status==='uncertain'||row.status==='not_attempted'))&&
     <button type="button" onClick={()=>void preview()}>Muat ulang rencana</button>}
   </div>
  </dialog>
 </>;
}
