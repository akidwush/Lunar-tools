import {useRef,useState,type PointerEvent} from 'react';
import {ImagePlus,Minus,Plus,Maximize,RotateCcw} from 'lucide-react';

export function ImageWorkspace({original,result,onFile,onPick,onReset}:{
 original:string;result:string;onFile:(file:File)=>void;onPick:()=>void;onReset:()=>void;
}){
 const [zoom,setZoom]=useState(1);
 const [pan,setPan]=useState({x:0,y:0});
 const [split,setSplit]=useState(50);
 const pointers=useRef(new Map<number,{x:number;y:number}>());
 const zoomBy=(ratio:number)=>setZoom(value=>Math.max(1,Math.min(10,value*ratio)));
 const fit=()=>{setZoom(1);setPan({x:0,y:0});};
 const release=(event:PointerEvent)=>pointers.current.delete(event.pointerId);
 function move(event:PointerEvent){
  const old=pointers.current.get(event.pointerId);
  if(!old)return;
  const other=[...pointers.current].find(([id])=>id!==event.pointerId)?.[1];
  const next={x:event.clientX,y:event.clientY};
  pointers.current.set(event.pointerId,next);
  if(other){
   const before=Math.hypot(old.x-other.x,old.y-other.y);
   if(before)zoomBy(Math.hypot(next.x-other.x,next.y-other.y)/before);
  }else setPan(value=>({x:value.x+next.x-old.x,y:value.y+next.y-old.y}));
 }
 return <div className="upscale-workspace">
  <div className="upscale-toolbar">
   <button aria-label="Pilih gambar" onClick={onPick}><ImagePlus size={19}/></button>
   <div className="upscale-zoom">
    <button aria-label="Perkecil zoom" onClick={()=>zoomBy(1/1.25)} disabled={zoom<=1}><Minus size={17}/></button>
    <output aria-label="Zoom">{Math.round(zoom*100)}%</output>
    <button aria-label="Perbesar zoom" onClick={()=>zoomBy(1.25)} disabled={zoom>=10}><Plus size={17}/></button>
   </div>
   <button aria-label="Sesuaikan canvas" onClick={fit}><Maximize size={18}/></button>
   <button aria-label="Reset" onClick={onReset}><RotateCcw size={18}/></button>
  </div>
  <div className={'upscale-preview'+(!original&&!result?' hd4-empty':'')} aria-label="Pratinjau gambar"
   onDragOver={event=>event.preventDefault()}
   onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)onFile(file);}}
   onWheel={event=>{if((original||result)&&event.ctrlKey)zoomBy(Math.exp(-event.deltaY*.002));}}
   onPointerDown={event=>{
    if(!original&&!result)return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
   }}
   onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
   {original||result?<div className="upscale-image-layer" style={{transform:`translate(${pan.x}px,${pan.y}px) scale(${zoom})`}}>
    {original&&<img alt="Gambar asli" src={original} referrerPolicy="no-referrer" draggable={false}/>}
    {result&&<img alt="Hasil enhancement" src={result} draggable={false} style={original?{clipPath:`inset(0 ${100-split}% 0 0)`}:undefined}/>}
   </div>:<button className="upscale-upload" onClick={onPick}><ImagePlus size={28}/><span>Pilih gambar</span><small>JPG, PNG, WebP</small></button>}
  </div>
  {original&&result&&<label className="upscale-compare"><span>Hasil</span><input type="range" aria-label="Perbandingan gambar" value={split} onChange={event=>setSplit(Number(event.target.value))}/><span>Asli</span></label>}
 </div>;
}
