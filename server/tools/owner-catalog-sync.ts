import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {SupabaseError,type createSupabaseTransport} from '../supabase-transport.ts';
import {planValidatedCatalog,type NewTool} from './catalog-sync.ts';
import {readCatalogSnapshot} from './supabase-catalog-store.ts';
import {implementedTools} from './manifest.ts';
import {toolRegistry} from './registry.ts';
import {validateRegistry} from './registry-validator.ts';

type Db=ReturnType<typeof createSupabaseTransport>['db'];
type Approval={fingerprint:string;expiresAt:number;confirmation:string};
type RowStatus='inserted'|'present'|'failed'|'uncertain'|'not_attempted';
const approvalLifetime=5*60_000;
const hex=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const stale=()=>Object.assign(new Error('CATALOG_PLAN_STALE'),{status:409});

function isApproval(value:Record<string,unknown>):value is Approval{
 return Object.keys(value).length===3&&hex(value.fingerprint)&&hex(value.confirmation)&&
  typeof value.expiresAt==='number'&&Number.isSafeInteger(value.expiresAt);
}

async function plan(db:Db){
 const snapshot=await readCatalogSnapshot(db);
 // The frontend registry is checked against ToolId by the required frontend build.
 const errors=validateRegistry(implementedTools,implementedTools.map(tool=>tool.id),toolRegistry);
 const result=await planValidatedCatalog({read:async()=>snapshot},implementedTools,errors);
 const fingerprint=createHash('sha256').update(JSON.stringify({
  snapshot,registrations:result.registrations,blockers:result.blockers,
  contracts:implementedTools.map(tool=>[tool.id,tool.contractVersion]),
 })).digest('hex');
 return {fingerprint,registrations:result.registrations,blockers:result.blockers};
}

function sign(key:string,target:string,owner:string,fingerprint:string,expiresAt:number){
 return createHmac('sha256',key)
  .update(JSON.stringify(['lunar-owner-catalog-v1',target,owner,fingerprint,expiresAt])).digest('hex');
}

export async function previewOwnerCatalog(db:Db,key:string,target:string,owner:string){
 const current=await plan(db);
 if(current.blockers.length||!current.registrations.length)return {...current,approval:null};
 const expiresAt=Date.now()+approvalLifetime;
 return {...current,approval:{
  fingerprint:current.fingerprint,expiresAt,
  confirmation:sign(key,target,owner,current.fingerprint,expiresAt),
 }};
}

export async function confirmOwnerCatalog(db:Db,key:string,target:string,owner:string,approval:Record<string,unknown>){
 if(!isApproval(approval))throw Object.assign(new Error('INVALID_CATALOG_CONFIRMATION'),{status:400});
 const {fingerprint,expiresAt,confirmation}=approval;
 const expected=sign(key,target,owner,fingerprint,expiresAt);
 if(expiresAt<=Date.now()||!timingSafeEqual(Buffer.from(confirmation,'hex'),Buffer.from(expected,'hex')))throw stale();

 const current=await plan(db);
 if(current.fingerprint!==fingerprint||current.blockers.length||expiresAt<=Date.now())throw stale();
 const budget=AbortSignal.timeout(45_000);
 const results:{id:string;status:RowStatus}[]=[];
 let stopped=false;
 for(const row of current.registrations){
  if(stopped||budget.aborted||expiresAt<=Date.now()){
   results.push({id:row.id,status:'not_attempted'});
   continue;
  }
  const status=await insertAuditedTool(db,owner,row,budget);
  results.push({id:row.id,status});
  stopped=status==='failed'||status==='uncertain';
 }
 return {results};
}

async function insertAuditedTool(db:Db,owner:string,row:NewTool,signal:AbortSignal):Promise<RowStatus>{
 try{
  // save_tool expects version zero only for new rows. It rejects existing versioned rows
  // and records the insert and actor in audit_log within the same transaction.
  const response=await db<unknown>('rpc/save_tool',{method:'POST',signal,body:{
   p_actor:owner,p_id:row.id,p_name:row.name,p_category:row.category_id,p_policy:row.access_policy,
   p_active:row.active,p_order:row.sort_order,p_version:0,p_maintenance:row.maintenance,p_message:row.maintenance_message,
  }});
  const saved:unknown=Array.isArray(response)&&response.length===1?response[0]:response;
  if(saved&&typeof saved==='object'&&'id' in saved&&saved.id===row.id&&
   'category_id' in saved&&saved.category_id===row.category_id&&
   'access_policy' in saved&&saved.access_policy===row.access_policy&&
   'active' in saved&&saved.active===false&&'version' in saved&&saved.version===row.version)return 'inserted';
 }catch(error){
  if(error instanceof SupabaseError){
   if(error.code==='40001'||error.code==='23505')return (await toolIsPresent(db,row.id,signal))?'present':'failed';
   if(error.code==='23503'||error.status<500)return 'failed';
  }
 }
 // A lost response may have committed. Re-read instead of retrying a write.
 return (await toolIsPresent(db,row.id,signal))?'present':'uncertain';
}

async function toolIsPresent(db:Db,id:string,signal:AbortSignal){
 try{
  const rows=await db<{id:string}[]>('tools?select=id&id=eq.'+encodeURIComponent(id),{signal});
  return Array.isArray(rows)&&rows.length===1&&rows[0]?.id===id;
 }catch{return false;}
}
