import {api} from '../auth/client';
import type {PublicAnnouncement,SiteSettings} from './contracts';
import {useEffect,useState} from 'react';

export type Website={settings:Partial<SiteSettings>;announcements:PublicAnnouncement[]};
const empty:Website={settings:{},announcements:[]};
const announcementRefreshMs=30_000;
export function useWebsite(){
 const [data,setData]=useState<Website>(empty);
 const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
 useEffect(()=>{
  let live=true;
  let serial=0;
  function refresh(){
   const request=++serial;
   void api('website').then((next:Website)=>{
    if(!next?.settings||typeof next.settings!=='object'||!Array.isArray(next.announcements))throw Error('INVALID_WEBSITE');
    if(live&&request===serial){setData(next);setState('ready')}
   }).catch(()=>{if(live&&request===serial)setState('error')});
  }
  function publicPage(){
   if(/^#\/(about|support|announcements|menu)$/.test(location.hash))refresh();
  }
  refresh();
  window.addEventListener('hashchange',publicPage);
  window.addEventListener('focus',publicPage);
  const timer=window.setInterval(()=>{
   if(document.visibilityState==='visible'&&/^#\/(announcements|menu)$/.test(location.hash))refresh();
  },announcementRefreshMs);
  return()=>{
   live=false;
   window.clearInterval(timer);
   window.removeEventListener('hashchange',publicPage);
   window.removeEventListener('focus',publicPage);
  };
 },[]);
 return {data,state};
}
export function useFavicon(url?:string){
 useEffect(()=>{
  if(!url)return;
  // Keep the document's existing icon declarations as the fallback.
  const icon=document.createElement('link');
  icon.rel='icon';
  icon.href=url;
  icon.referrerPolicy='no-referrer';
  icon.dataset.websiteFavicon='';
  document.head.append(icon);
  return()=>icon.remove();
 },[url]);
}
export const dateText=(iso:string)=>new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short'}).format(new Date(iso));
