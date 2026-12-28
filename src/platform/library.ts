import {useSyncExternalStore} from 'react';
import type {PublicAnnouncement} from './contracts';

type Download={id:string;tool:string;name:string;at:number};
type AnnouncementRevision=Pick<PublicAnnouncement,'id'|'version'>;
type Library={favorites:string[];recent:string[];downloads:Download[];announcementReads:AnnouncementRevision[]};
const key='lunar-library-v1';
const change='lunar-library-changed';
const empty:Library={favorites:[],recent:[],downloads:[],announcementReads:[]};
let raw:string|null|undefined;
let snapshot=empty;
function read(){
 try{
  const value=localStorage.getItem(key);
  if(value!==raw){
   raw=value;
   const candidate:Partial<Library>|null=value?JSON.parse(value):empty;
   const ids=(items:unknown):string[]=>Array.isArray(items)?items.filter((id):id is string=>typeof id==='string').slice(0,60):[];
   snapshot=candidate?{favorites:ids(candidate.favorites),recent:ids(candidate.recent),
    downloads:Array.isArray(candidate.downloads)?candidate.downloads
     .filter(x=>x&&typeof x.name==='string'&&typeof x.tool==='string'&&typeof x.at==='number'&&Number.isFinite(new Date(x.at).getTime()))
     .slice(0,60).map((x,index)=>({id:typeof x.id==='string'&&x.id?x.id:'legacy-'+index,tool:x.tool,name:x.name,at:x.at})):[],
    announcementReads:Array.isArray(candidate.announcementReads)?candidate.announcementReads
     .filter(x=>x&&typeof x.id==='string'&&Number.isSafeInteger(x.version)&&x.version>0).slice(0,120):[],
   }:empty;
  }
 }catch{}
 return snapshot;
}
function update(next:Library){
 snapshot=next;
 try{const value=JSON.stringify(next);localStorage.setItem(key,value);raw=value}catch{}
 window.dispatchEvent(new Event(change));
}
function subscribe(listener:()=>void){
 window.addEventListener(change,listener);
 window.addEventListener('storage',listener);
 return()=>{window.removeEventListener(change,listener);window.removeEventListener('storage',listener)};
}
export const useLibrary=()=>useSyncExternalStore(subscribe,read);
export function toggleFavorite(id:string){
 const data=read();
 const favorites=data.favorites.includes(id)?data.favorites.filter(item=>item!==id):[id,...data.favorites].slice(0,60);
 update({...data,favorites});
}
export function markToolUsed(id:string){
 const data=read();
 if(data.recent[0]===id)return;
 update({...data,recent:[id,...data.recent.filter(item=>item!==id)].slice(0,20)});
}
export function markDownload(name:string){
 const id=location.hash.match(/^#\/tools\/([a-z][a-z0-9_-]{0,63})$/)?.[1];
 if(!id||!name)return;
 const data=read();
 const at=Date.now();
 const downloadId=crypto.randomUUID?.()??('download-'+at+'-'+Math.random().toString(36).slice(2));
 update({...data,downloads:[{id:downloadId,tool:id,name:name.slice(0,180),at},...data.downloads].slice(0,60)});
}
export function listenForDownloads(){
 const onClick=(event:MouseEvent)=>{
  if(event.defaultPrevented||!(event.target instanceof Element))return;
  const anchor=event.target.closest<HTMLAnchorElement>('a[download][href]');
  if(anchor?.download)markDownload(anchor.download);
 };
 document.addEventListener('click',onClick);
 return()=>document.removeEventListener('click',onClick);
}
export function clearDownloads(){
 update({...read(),downloads:[]});
}
export function removeDownload(id:string){
 const data=read();
 update({...data,downloads:data.downloads.filter(item=>item.id!==id)});
}
export function isAnnouncementRead(item:AnnouncementRevision,reads:readonly AnnouncementRevision[]){
 return reads.some(entry=>entry.id===item.id&&entry.version>=item.version);
}
export function markAnnouncementRead(item:AnnouncementRevision){
 const data=read();
 if(isAnnouncementRead(item,data.announcementReads))return;
 const revision={id:item.id,version:item.version};
 update({...data,announcementReads:[revision,...data.announcementReads.filter(entry=>entry.id!==item.id)].slice(0,120)});
}
