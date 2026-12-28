import {api} from '../auth/client';
import type {Announcement,SiteSettings} from '../../server/platform';
import {useEffect,useState} from 'react';

export type Website={settings:Partial<SiteSettings>;announcements:Pick<Announcement,'id'|'title'|'body'|'starts_at'>[]};
const empty:Website={settings:{},announcements:[]};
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
   if(/^#\/(about|support|announcements)$/.test(location.hash))refresh();
  }
  refresh();
  window.addEventListener('hashchange',publicPage);
  window.addEventListener('focus',publicPage);
  return()=>{live=false;window.removeEventListener('hashchange',publicPage);window.removeEventListener('focus',publicPage)};
 },[]);
 return {data,state};
}
export const dateText=(iso:string)=>new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short'}).format(new Date(iso));
