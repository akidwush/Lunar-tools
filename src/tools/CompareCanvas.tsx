import {useEffect,useState} from 'react';
export default function CompareCanvas({raster,vector,view}:{raster:string;vector:string;view:'original'|'split'|'vector'}){
 const [position,setPosition]=useState(50);
 useEffect(()=>setPosition(50),[raster,vector]);
 const compare=view==='split'&&!!raster&&!!vector;
 return <div className="lt-canvas">
 {(!raster&& !vector)||(view==='vector'&&!vector)?<p className="lt-canvas-empty">{view==='vector'?'Belum ada SVG.':'Pilih gambar untuk memulai.'}</p>:<>
 {(view!=='vector'||!vector)&&raster&&<img className="lt-canvas-image" src={raster} alt="Raster asli" draggable={false}/>}
 {view!=='original'&&vector&&<img className="lt-canvas-image" src={vector} alt="Hasil SVG" draggable={false} style={compare?{clipPath:'inset(0 0 0 '+position+'%)'}:undefined}/>}
 {compare&&<><span className="lt-compare-label lt-left">Original</span><span className="lt-compare-label lt-right">SVG</span><div className="lt-compare-line" style={{left:position+'%'}} aria-hidden="true"><span>‹ ›</span></div><input className="lt-compare-range" type="range" min={0} max={100} step={1} value={position} aria-label="Geser perbandingan original dan SVG" aria-valuetext={position+' persen original'} onChange={e=>setPosition(Number(e.target.value))}/></>}
 </>}
 </div>
}
