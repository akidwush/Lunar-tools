import {useEffect,useId,useRef,useState} from 'react';
import type {Layer,Project,Rig,Role} from './types';

export const labels:Record<Role,string>={
 static:'Statis',backHair:'Rambut belakang',frontHair:'Rambut depan',face:'Wajah',eye:'Mata',
 mouth:'Mulut',cloth:'Kain',body:'Tubuh',headwear:'Aksesori kepala',arm:'Lengan',ear:'Telinga',
 ribbon:'Pita',earring:'Anting',necklace:'Kalung',ornament:'Ornamen',
};

export function Thumbnail({layer}:{layer:Layer}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const image=layer.image;
 useEffect(()=>{
  const context=canvas.current?.getContext('2d');
  if(!context)return;
  const scale=40/Math.max(image.width,image.height), width=image.width*scale, height=image.height*scale;
  context.clearRect(0,0,40,40);
  context.drawImage(image,(40-width)/2,(40-height)/2,width,height);
 },[image]);
 return <canvas ref={canvas} aria-hidden="true" width={40} height={40}/>;
}

export default function LayerPicker({project,rig,selected,onChoose}:{
 project:Project;rig:Rig;selected:number;onChoose:(id:number)=>void;
}){
 const id=useId();
 const [open,setOpen]=useState(false);
 const [query,setQuery]=useState('');
 const trigger=useRef<HTMLButtonElement>(null);
 const search=useRef<HTMLInputElement>(null);
 const list=useRef<HTMLUListElement>(null);
 const term=query.trim().toLowerCase();
 const matches=[...rig.layers].reverse().filter(binding=>
  (project.layers[binding.id].name+' '+labels[binding.role]+' '+binding.role).toLowerCase().includes(term));
 const current=project.layers[selected]?.name;
 useEffect(()=>{if(open)search.current?.focus();},[open]);
 useEffect(()=>{if(list.current)list.current.scrollTop=0;},[query]);
 function close(){
  setOpen(false);
  trigger.current?.focus({preventScroll:true});
 }
 return <div className="motion-layer-picker">
  <button ref={trigger} type="button" aria-expanded={open} aria-controls={id} onClick={()=>{
   if(open)close();
   else{setQuery('');setOpen(true);}
  }}>{current?'Layer aktif · '+current:'Pilih layer'}</button>
  <section id={id} hidden={!open} aria-label="Pilih layer" onKeyDown={event=>{
   if(event.key==='Escape'){event.preventDefault();close();}
  }}>
   {open&&<>
    <div className="motion-layer-search">
     <input ref={search} type="search" autoComplete="off" aria-label="Cari layer" placeholder="Cari nama atau jenis" value={query}
      onChange={event=>setQuery(event.target.value)}/>
     <button type="button" onClick={close}>Tutup</button>
    </div>
    <ul className="motion-layer-choices" aria-label="Hasil layer" ref={list}>
     {matches.map(binding=>{
      const item=project.layers[binding.id];
      return <li key={binding.id}>
       <button type="button" aria-current={binding.id===selected?'true':undefined} onClick={()=>{onChoose(binding.id);close();}}>
        <Thumbnail layer={item}/>
        <span><strong>{item.name}</strong><small>{labels[binding.role]}{binding.visible?'':' · Tersembunyi'}</small></span>
       </button>
      </li>;
     })}
    </ul>
    {matches.length===0&&<p role="status">Layer tidak ditemukan.</p>}
   </>}
  </section>
 </div>;
}
