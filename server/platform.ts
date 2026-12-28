import {createHmac} from 'node:crypto';
import {uuid} from './auth-core.ts';
import {SupabaseError, type environmentTransport} from './supabase-transport.ts';

export interface SiteSettings {
 name:string; logo:string; banner:string; video:string; about:string; support:string;
 links:{label:string;url:string}[]; maintenance:boolean; maintenanceMessage:string;
}
export type SettingsRow={config:Partial<SiteSettings>;version:number};
export type Announcement={id:string;title:string;body:string;status:'draft'|'active'|'archived';starts_at:string;ends_at:string|null;version:number};
export type Feedback={id:string;kind:'feedback'|'bug';message:string;status:'new'|'reviewing'|'resolved';version:number;created_at:string};
export type Overview={users:{total:number;vipActive:number;vipExpired:number;suspended:number};tools:{active:number;inactive:number;maintenance:number};categories:{active:number;inactive:number};service:{database:'reachable';maintenance:boolean}};
export type AuditEntry={id:number;actor:string|null;action:string;entity_id:string;created_at:string};
export type Listing<T>={items:T[];page:number;hasMore:boolean};
export const blankSettings:SiteSettings={name:'',logo:'',banner:'',video:'',about:'',support:'',links:[],maintenance:false,maintenanceMessage:''};
const invalid=()=>Object.assign(Error('INVALID_PLATFORM_INPUT'),{status:400});
const readText=(value:unknown,max:number,min=0)=>{
 if(typeof value!=='string'||value.length>max||value.trim().length<min)throw invalid();
 return value.trim();
};
const webUrl=(value:unknown)=>{
 const input=readText(value,500);
 if(!input)return '';
 try{const url=new URL(input);if(url.protocol==='https:'&&!url.username&&!url.password)return url.href}catch{}
 throw invalid();
};
function object(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
 return Object.fromEntries(Object.entries(value));
}
function revision(value:unknown){
 if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>=2147483647)throw invalid();
 return value;
}
function config(value:unknown):SiteSettings{
 const b=object(value);
 if(typeof b.maintenance!=='boolean'||!Array.isArray(b.links)||b.links.length>8)throw invalid();
 return {name:readText(b.name,80),logo:webUrl(b.logo),banner:webUrl(b.banner),video:webUrl(b.video),about:readText(b.about,4000),
  support:readText(b.support,4000),maintenance:b.maintenance,maintenanceMessage:readText(b.maintenanceMessage,300),
  links:b.links.map(raw=>{const item=object(raw);const url=webUrl(item.url);if(!url)throw invalid();return {label:readText(item.label,50,1),url}})};
}
function date(value:unknown){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)||!Number.isFinite(Date.parse(value)))throw invalid();
 const normalized=new Date(value).toISOString();
 if(normalized.slice(0,19)!==value.slice(0,19))throw invalid();
 return normalized;
}
const actions=['user.manage','tool.save','category.save','catalog.sync.insert','website.save','announcement.save','feedback.review'];
const feedbackStatuses=['new','reviewing','resolved'];
type DB=ReturnType<typeof environmentTransport>['db'];
type Input={path:string;method:string;params:URLSearchParams;actor?:string;body:()=>Promise<Record<string,unknown>>;address:string;secret?:string};
function page(params:URLSearchParams){
 const page=Number(params.get('page')??'1');
 if(!Number.isInteger(page)||page<1||page>10000)throw invalid();
 return page;
}
const PAGE_SIZE=20;
async function list<T>(db:DB,query:string,page:number):Promise<Listing<T>>{
 const rows=await db<T[]>(query+'&limit='+(PAGE_SIZE+1)+'&offset='+((page-1)*PAGE_SIZE));
 return {items:rows.slice(0,PAGE_SIZE),page,hasMore:rows.length>PAGE_SIZE};
}
export async function checkWebsiteMaintenance(db:DB):Promise<boolean>{
 try{
  const [settings]=await db<{config:Pick<SiteSettings,'maintenance'>}[]>('website_settings?select=config&singleton=eq.true&limit=1');
  return settings?.config.maintenance===true;
 }catch(error){
  // Existing installs can still serve tools before the additive migration.
  if(error instanceof SupabaseError&&error.code==='PGRST205')return false;
  throw error;
 }
}
export async function platformRequest(db:DB,{path,method,params,actor,body,address,secret}:Input):Promise<unknown|undefined>{
 if(path==='/api/website'&&method==='GET'){
  const now=encodeURIComponent(new Date().toISOString());
  try{
   const [[settings],announcements]=await Promise.all([
    db<SettingsRow[]>('website_settings?select=config,version&singleton=eq.true&limit=1'),
    db<Pick<Announcement,'id'|'title'|'body'|'starts_at'>[]>('announcements?select=id,title,body,starts_at&status=eq.active&starts_at=lte.'+now+'&or=(ends_at.is.null,ends_at.gt.'+now+')&order=starts_at.desc,id.asc&limit=50'),
   ]);
   return {settings:settings?.config??{},announcements};
  }catch(error){
   if(error instanceof SupabaseError&&error.code==='PGRST205')return {settings:{},announcements:[]};
   throw error;
  }
 }
 if(path==='/api/feedback'&&method==='POST'){
  const b=await body();
  if(b.kind!=='feedback'&&b.kind!=='bug')throw invalid();
  if(!secret)throw Error('SUPABASE_NOT_CONFIGURED');
  const key=createHmac('sha256',secret).update('lunar-feedback-v1:').update(address).digest('hex');
  if(!await db<boolean>('rpc/platform_submit_feedback',{method:'POST',body:{p_key:key,p_kind:b.kind,p_message:readText(b.message,2000,10)}}))
   throw Object.assign(Error('RATE_LIMITED'),{status:429});
  return {ok:true};
 }
 if(!actor)return undefined;
 if(path==='/api/admin/overview'&&method==='GET'){
  const [counts,maintenance]=await Promise.all([db<Omit<Overview,'service'>>('rpc/platform_overview',{method:'POST',body:{}}),checkWebsiteMaintenance(db)]);
  return {...counts,service:{database:'reachable',maintenance}};
 }
 if(path==='/api/admin/website'){
  if(method==='GET')return (await db<SettingsRow[]>('website_settings?singleton=eq.true&limit=1'))[0];
  if(method==='POST'){
   const b=await body();
   const version=await db<number>('rpc/platform_save_settings',{method:'POST',body:{p_actor:actor,p_config:config(b.config),p_version:revision(b.version)}});
   return {version};
  }
 }
 if(path==='/api/admin/announcements'){
  if(method==='GET')return list<Announcement>(db,'announcements?order=updated_at.desc,id.asc',page(params));
  if(method==='POST'){
   const b=await body();
   const start=date(b.starts_at);
   const end=b.ends_at===null?null:date(b.ends_at);
   if((b.id!==null&&!uuid(b.id))||!['draft','active','archived'].some(status=>status===b.status)||end&&end<=start)throw invalid();
   const id=await db<string>('rpc/platform_save_announcement',{method:'POST',body:{p_actor:actor,p_id:b.id,p_version:revision(b.version),
    p_title:readText(b.title,120,1),p_body:readText(b.body,3000,1),p_status:b.status,p_starts:start,p_ends:end}});
   return {id};
  }
 }
 if(path==='/api/admin/feedback'){
  if(method==='GET'){
   const status=params.get('status');
   if(status&&!feedbackStatuses.includes(status))throw invalid();
   return list<Feedback>(db,'feedback?order=created_at.desc,id.asc'+(status?'&status=eq.'+status:''),page(params));
  }
  if(method==='POST'){
   const b=await body();
   if(!uuid(b.id)||!feedbackStatuses.some(status=>status===b.status))throw invalid();
   await db('rpc/platform_review_feedback',{method:'POST',body:{p_actor:actor,p_id:b.id,p_version:revision(b.version),p_status:b.status}});
   return {ok:true};
  }
 }
 if(path==='/api/admin/audit'&&method==='GET'){
  const action=params.get('action');
  if(action&&!actions.includes(action))throw invalid();
  const result=await list<AuditEntry>(db,'audit_log?select=id,actor,action,entity_id,created_at&order=id.desc'+(action?'&action=eq.'+action:''),page(params));
  return {...result,actions,items:result.items.map(({id,actor,action,entity_id,created_at})=>({id,actor:uuid(actor)?actor:null,
   action:actions.includes(action)?action:'other',entity_id:actions.includes(action)&&/^[a-zA-Z0-9_-]{1,64}$/.test(entity_id)&&!/^sb_|^eyJ/.test(entity_id)?entity_id:'[redacted]',created_at}))};
 }
 return undefined;
}
