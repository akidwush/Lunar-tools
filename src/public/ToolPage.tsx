import {markToolUsed,toggleFavorite,useLibrary} from '../platform/library';
import {Star} from 'lucide-react';
import {toolPages} from '../tools/registry';
import {isImplementedTool} from '../../server/tools/manifest';
import {Suspense} from 'react';
import {useEffect,useState} from 'react';import {checkTool,type Tool} from './catalog';
export default function ToolPage({id,tool,maintenanceMessage}:{id:string;tool?:Tool;maintenanceMessage?:string}){const [status,setStatus]=useState('loading');useEffect(()=>{let alive=true;setStatus('loading');checkTool(id).then(()=>{if(alive)setStatus('ready')}).catch(e=>{if(alive)setStatus(e.message)});return()=>{alive=false}},[id]);const implemented=isImplementedTool(id);
 const Page=implemented?toolPages[id]:null;
 const {favorites}=useLibrary();const saved=favorites.includes(id);
 useEffect(()=>{if(implemented&&status==='ready')markToolUsed(id)},[id,implemented,status]);
 return Page&&status==='ready'?<><button className="route-item vision-glass platform-star" type="button" aria-pressed={saved} onClick={()=>toggleFavorite(id)}><Star size={17} aria-hidden="true"/>{saved?'Favorit tersimpan':'Simpan favorit'}</button><Suspense fallback={<p>Memuat tool...</p>}><Page/></Suspense></>:<section className="route-card vision-glass"><p>{status==='loading'?'Memeriksa akses...':status==='ready'?'Tool tidak tersedia.':status==='SITE_MAINTENANCE'?(maintenanceMessage||'Website sedang maintenance.'):status==='TOOL_MAINTENANCE'?tool?.maintenance_message||'Tool sedang maintenance.':status==='TOOL_ACCESS_DENIED'?'Akses tidak diizinkan untuk akun ini.':status==='TOOL_NOT_FOUND'?'Tool tidak ditemukan.':'Tidak dapat memeriksa akses.'}</p>{status==='TOOL_ACCESS_DENIED'&&implemented&&tool?.access_policy!=='guest'&&<a className="route-item vision-glass mt-4" href={'/login?tool='+encodeURIComponent(id)}>Masuk / ganti akun</a>}</section>}
