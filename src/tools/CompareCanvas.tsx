import {useEffect,useRef,useState} from 'react';
import {Minus,Plus,Maximize2} from 'lucide-react';
import './vecto-preview.js';

declare global {
 interface Window {vectoPreview?:{mount:(root:HTMLElement,before:string|null,after:string|null,beforeVector:boolean,afterVector:boolean)=>void;dispose:(root:HTMLElement)=>void}}
}
type View='original'|'split'|'vector';
export default function CompareCanvas({raster,vector,view}:{raster:string;vector:string;view:View}){
 const root=useRef<HTMLDivElement>(null);
 const [split,setSplit]=useState(50);
 const [zoom,setZoom]=useState(1);
 const compare=view==='split'&&!!raster&&!!vector;
 const before=view==='vector'&&vector?vector:raster;
 const after=compare?vector:null;
 const beforeVector=view==='vector'&&!!vector;
 useEffect(()=>{
  const element=root.current;
  if(!element||!window.vectoPreview)return;
  window.vectoPreview.mount(element,before||null,after||null,beforeVector,!!after);
 },[before,after,beforeVector]);
 useEffect(()=>{
  const element=root.current;
  return ()=>{if(element)window.vectoPreview?.dispose(element)}
 },[]);
 useEffect(()=>{setSplit(50);setZoom(1)},[raster,vector,view]);
 const sliderText=zoom<10?zoom.toFixed(zoom>=5?1:2).replace(/0+$/,'').replace(/\.$/,''):zoom<100?zoom.toFixed(1).replace(/\.0$/,''):String(Math.round(zoom));
 const notifyZoom=()=>{const el=root.current?.querySelector('[data-preview-reset]');const txt=el?.textContent||'1×';const v=Number(txt.split('×')[0]);if(Number.isFinite(v))setZoom(v)};
 return <div className="lt-vecto-preview" ref={root} data-comparison={compare?'true':'false'}>
  <div className="lt-zoom-controls" aria-label="Kontrol zoom canvas">
   <button type="button" data-preview-zoom-out aria-label="Perkecil canvas" onClick={notifyZoom}><Minus size={16}/></button>
   <button type="button" data-preview-reset aria-label="Reset zoom ke ukuran pas" onClick={notifyZoom}>{sliderText}× · Pas</button>
   <button type="button" data-preview-zoom-in aria-label="Perbesar canvas" onClick={notifyZoom}><Plus size={16}/></button>
   <button type="button" data-preview-max aria-label="Zoom maksimum 1000 kali" onClick={notifyZoom}>1000×</button>
  </div>
  <label className="lt-zoom-range-label"><span>ZOOM</span><input data-preview-zoom-range type="range" min="0" max="1000" defaultValue="0" aria-label="Zoom canvas dari 1 sampai 1000 kali" /></label>
  <div className="lt-canvas lt-vecto-stage" data-preview-viewport role="group" aria-label="Canvas interaktif, geser untuk menggerakkan gambar dan cubit untuk zoom" tabIndex={0}>
   {!before&&<p className="lt-canvas-empty">Pilih gambar untuk memulai.</p>}
   <div className="lt-vecto-layer lt-vecto-before" data-preview-before>
    <canvas data-preview-raster aria-hidden="true"/>
    <div data-preview-vector className="lt-native-svg" aria-hidden="true"/>
   </div>
   <div className="lt-vecto-layer lt-vecto-after" data-preview-after>
    <canvas data-preview-raster aria-hidden="true"/>
    <div data-preview-vector className="lt-native-svg" aria-hidden="true"/>
   </div>
   {compare&&<>
    <span className="lt-compare-label lt-left">Original</span><span className="lt-compare-label lt-right">SVG</span>
    <div className="lt-compare-divider" data-preview-divider aria-hidden="true"><i/></div>
    <div className="lt-compare-handle" data-preview-handle role="slider" tabIndex={0} aria-label="Batas original dan SVG" aria-valuemin={0} aria-valuemax={100} aria-valuenow={split}>‹ ›</div>
   </>}
   <p className="lt-preview-loading" data-preview-loading role="status" hidden>Memuat canvas…</p>
  </div>
  {compare&&<label className="lt-split-control">Perbandingan <span data-preview-split-label>{split}%</span><input type="range" data-preview-split-range min="0" max="100" defaultValue="50" aria-label="Geser perbandingan original dan SVG"/></label>}
  <p className="lt-gesture-tip">Cubit untuk zoom · Geser canvas untuk berpindah · Ketuk Pas untuk reset</p>
 </div>
}
