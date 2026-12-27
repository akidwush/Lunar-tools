import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from '../auth/client';

export type Category={id:string;name:string;active:boolean;sort_order:number;version:number};
type Props={
 categories:Category[];
 toolCounts:ReadonlyMap<string,number>;
 onSaved:()=>Promise<void>;
 onViewTools:(id:string)=>void;
};

export default function Categories({categories,toolCounts,onSaved,onViewTools}:Props){
 const [edit,setEdit]=useState<Category|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const editorHeading=useRef<HTMLHeadingElement>(null);
 const selected=edit?.version?edit.id:'';
 const editing=edit!==null;

 useEffect(()=>{
  if(editing)editorHeading.current?.focus();
 },[editing,selected]);

 function open(category:Category){
  setEdit(category);
  setError('');
  setNotice('');
 }

 async function save(event:FormEvent){
  event.preventDefault();
  if(!edit)return;
  setBusy(true);
  setError('');
  try{
   await api('admin/categories',edit);
   setEdit(null);
   try{
    await onSaved();
    setNotice(edit.name+' disimpan.');
   }catch{
    setNotice('Kategori tersimpan. Muat ulang halaman untuk melihat perubahan.');
   }
  }catch{
   setError('Kategori belum tersimpan. Periksa ID dan nama, lalu coba lagi.');
  }finally{setBusy(false);}
 }

 return <section className="vision-glass admin-panel" aria-labelledby="admin-categories-title">
  <h2 id="admin-categories-title">Management Kategori</h2>
  {error&&<p className="admin-error" role="alert">{error}</p>}
  {notice&&<p className="admin-tool-notice" role="status">{notice}</p>}
  {edit?<form className="admin-editor" onSubmit={save} aria-labelledby="admin-category-editor">
   <h3 ref={editorHeading} id="admin-category-editor" tabIndex={-1}>{edit.version?'Edit kategori':'Tambah kategori'}</h3>
   <label>ID<input required disabled={busy||edit.version>0} value={edit.id} onChange={event=>setEdit({...edit,id:event.target.value})}/></label>
   <label>Nama<input required maxLength={80} disabled={busy} value={edit.name} onChange={event=>setEdit({...edit,name:event.target.value})}/></label>
   <label>Urutan<input type="number" disabled={busy} value={edit.sort_order} onChange={event=>setEdit({...edit,sort_order:Number(event.target.value)})}/></label>
   <label className="admin-toggle"><input type="checkbox" disabled={busy} checked={edit.active} onChange={event=>setEdit({...edit,active:event.target.checked})}/>Aktif</label>
   <div className="admin-form-actions">
    <button disabled={busy}>{busy?'Menyimpan…':'Simpan'}</button>
    <button className="admin-button-secondary" type="button" disabled={busy} onClick={()=>{setEdit(null);setError('');}}>Batal</button>
   </div>
  </form>:<>
   <button type="button" onClick={()=>open({id:'',name:'',active:true,sort_order:0,version:0})}>Tambah kategori</button>
   <div className="admin-category-list">
    {categories.map(category=><div className="admin-category-row" key={category.id}>
     <div className="admin-person">
      <strong>{category.name}</strong>
      <span className="admin-person-id">{category.id} · Urutan {category.sort_order}</span>
      <span className={'admin-status'+(category.active?'':' admin-status-warning')}>{category.active?'Aktif':'Nonaktif'}</span>
     </div>
     <div className="admin-category-actions">
      <button type="button" className="admin-button-secondary" aria-label={'Lihat '+(toolCounts.get(category.id)??0)+' tool di '+category.name} onClick={()=>onViewTools(category.id)}>
       {toolCounts.get(category.id)??0} tool
      </button>
      <button type="button" className="admin-button-secondary" aria-label={'Edit kategori '+category.name} onClick={()=>open(category)}>Edit</button>
     </div>
    </div>)}
   </div>
  </>}
 </section>;
}
