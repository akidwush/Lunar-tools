import {createHash,randomUUID} from 'node:crypto';
import type {ProviderId} from './orchestrator.ts';
import type {ImageInput} from './providers/primary.ts';

export type ValidatedResult = Readonly<{bytes:Uint8Array;mime:ImageInput['mime'];width:number;height:number}>;
type State = {state:'running'}|{state:'success';result:ValidatedResult}|{state:'failed'|'cancelled'|'outcome_unknown'};
type Job = {id:string;owner:string;fingerprint:string;expires:number;controller:AbortController;state:State;upstream?:{provider:ProviderId;taskId:string}};
export class JobStore {
 private readonly jobs=new Map<string,Job>();
 private readonly now:()=>number;
 private readonly ttl:number;
 private readonly capacity:number;
 private readonly maxResultBytes:number;
 private readonly maxCacheBytes:number;
 constructor(now:()=>number=Date.now,ttl=30*60_000,capacity=32,maxResultBytes=32_000_000,maxCacheBytes=64_000_000){
  this.now=now;this.ttl=ttl;this.capacity=capacity;this.maxResultBytes=maxResultBytes;this.maxCacheBytes=maxCacheBytes;
 }
 private sweep(){
  for(const [id,job] of this.jobs)if(job.expires<=this.now()){
   job.controller.abort();this.jobs.delete(id);
  }
 }
 submit(owner:string,input:ImageInput):{id:string;duplicate:boolean;signal:AbortSignal}{
  this.sweep();
  if(!owner||input.bytes.byteLength===0||input.bytes.byteLength>3_000_000)throw Error('UPSCALE_INPUT_INVALID');
  const fingerprint=createHash('sha256').update(input.bytes).update(JSON.stringify([input.mime,input.width,input.height,input.scale,input.style,input.noise])).digest('hex');
  for(const job of this.jobs.values())if(job.owner===owner&&job.fingerprint===fingerprint)return {id:job.id,duplicate:true,signal:job.controller.signal};
  if(this.jobs.size>=this.capacity)throw Error('UPSCALE_CAPACITY');
  const job:Job={id:randomUUID(),owner,fingerprint,expires:this.now()+this.ttl,controller:new AbortController(),state:{state:'running'}};
  this.jobs.set(job.id,job);
  return {id:job.id,duplicate:false,signal:job.controller.signal};
 }
 private owned(owner:string,id:string):Job{
  this.sweep();const job=this.jobs.get(id);
  if(!job||job.owner!==owner)throw Error('UPSCALE_JOB_NOT_FOUND');
  return job;
 }
 bindTask(owner:string,id:string,provider:ProviderId,taskId:string):void{
  const job=this.owned(owner,id);
  if(job.state.state!=='running'||job.controller.signal.aborted)throw Error('UPSCALE_JOB_INACTIVE');
  if(job.upstream&&(job.upstream.provider===provider||provider!=='fallback'))throw Error('UPSCALE_TASK_CONFLICT');
  job.upstream={provider,taskId};
 }
 finish(owner:string,id:string,state:State):boolean{
  const job=this.owned(owner,id);
  if(job.state.state!=='running'||state.state==='running'||job.controller.signal.aborted)return false;
  if(state.state==='success'){
   if(!state.result.bytes.byteLength||state.result.bytes.byteLength>this.maxResultBytes)throw Error('UPSCALE_RESULT_LIMIT');
   let cached=0;
   for(const entry of this.jobs.values())if(entry.state.state==='success')cached+=entry.state.result.bytes.byteLength;
   if(cached+state.result.bytes.byteLength>this.maxCacheBytes)throw Error('UPSCALE_CACHE_LIMIT');
   job.state={state:'success',result:{...state.result,bytes:state.result.bytes.slice()}};
  }else job.state=state;
  return true;
 }
 cancel(owner:string,id:string):void{
  const job=this.owned(owner,id);
  if(job.state.state==='running'){job.state={state:'cancelled'};job.controller.abort();}
 }
 read(owner:string,id:string):State{
  const state=this.owned(owner,id).state;
  return state.state==='success'?{state:'success',result:{...state.result,bytes:state.result.bytes.slice()}}:{...state};
 }
}
// Process-local only. Do not use as distributed idempotency or resume lost jobs.
