import {useState} from 'react';
import {Studio} from '../shared/Local';
import './styles.css';

const categories={motion:'Transfer gerakan',animation:'Animasi karakter',replace:'Ganti karakter'} as const;
type Category=keyof typeof categories;
const filters=[['all','Semua'],['motion',categories.motion],['animation',categories.animation],['replace',categories.replace]] as const;
const services=[
 {name:'Wan2.2 Animate',host:'ModelScope',category:'motion',url:'https://www.modelscope.cn/studios/Wan-AI/Wan2.2-Animate'},
 {name:'Wan2.2 Animate ZeroGPU',host:'Hugging Face',category:'motion',url:'https://huggingface.co/spaces/alexnasa/Wan2.2-Animate-ZEROGPU'},
 {name:'Wan2.2 Animate Free',host:'Hugging Face',category:'motion',url:'https://huggingface.co/spaces/neop3/Wan2.2-Animate-free'},
 {name:'Viggle Motion',host:'Viggle',category:'animation',url:'https://viggle.ai/tools/image-to-video-ai'},
 {name:'Viggle Animate',host:'Hugging Face',category:'animation',url:'https://huggingface.co/spaces/Viggle/viggle-animate'},
 {name:'Wan Character Replace',host:'Hugging Face',category:'replace',url:'https://huggingface.co/spaces/neksjgg/wan22-animate-character-replace'},
] as const satisfies readonly {name:string;host:string;category:Category;url:`https://${string}`}[];

export default function MotionControl(){
 const [filter,setFilter]=useState<Category|'all'>('all');
 const shown=filter==='all'?services:services.filter(service=>service.category===filter);
 return <Studio title="Motion Control">
  <div className="motion-directory-filters" role="group" aria-label="Filter layanan Motion Control">
   {filters.map(([value,label])=><button type="button" key={value} aria-pressed={filter===value}
    onClick={()=>setFilter(value)}>{label}</button>)}
  </div>
  <p className="motion-directory-count" role="status">{shown.length} layanan eksternal</p>
  <ul className="motion-directory-list" aria-label="Layanan Motion Control">
   {shown.map(({name,host,category,url})=><li key={url}>
    <div className="motion-directory-service"><strong>{name}</strong><span>{host} · {categories[category]}</span></div>
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label={'Buka '+name+' di tab baru'}>Buka situs</a>
   </li>)}
  </ul>
 </Studio>;
}
