import {PrimaryError,type ImageInput,type Created,type Status} from './providers/primary.ts';
export type ProviderId='primary'|'fallback';
export interface UpscaleProvider{
 create(input:ImageInput,signal:AbortSignal):Promise<Created>;
 status(taskId:string,signal:AbortSignal):Promise<Status>;
}
export type JobResult={state:'success';provider:ProviderId;taskId:string;resultUrl:string}|{state:'failed'|'cancelled'|'outcome_unknown';provider:ProviderId};
export type ExecutionPolicy={
 deadlineMs:number;
 allowFallback:(code:string)=>boolean;
 onTask?:(provider:ProviderId,taskId:string)=>void;
};
export async function runUpscale(input:ImageInput,providers:Readonly<Record<ProviderId,UpscaleProvider>>,signal:AbortSignal,wait:(signal:AbortSignal)=>Promise<void>,policy:ExecutionPolicy={deadlineMs:600000,allowFallback:()=>false}):Promise<JobResult>{
 const budget=AbortSignal.any([signal,AbortSignal.timeout(policy.deadlineMs)]);
 let provider:ProviderId='primary';
 const stopped=():JobResult=>({state:signal.aborted?'cancelled':'outcome_unknown',provider});
 for(const id of ['primary','fallback'] as const){
  provider=id;
  if(budget.aborted)return stopped();
  let created:Created;
  try{created=await providers[id].create(input,budget);}
  catch(e){
   if(budget.aborted)return stopped();
   // No create retry. Only explicitly proven, policy-approved pre-submission failure can switch.
   if(e instanceof PrimaryError&&e.outcome==='definitive'&&e.code==='BIGJPG_OSS_UPLOAD_FAILED'&&id==='primary'&&policy.allowFallback(e.code))continue;
   return {state:e instanceof PrimaryError&&e.outcome==='definitive'?'failed':'outcome_unknown',provider};
  }
  try{
   policy.onTask?.(id,created.taskId);
   let retries=0;
   for(let attempt=0;attempt<240;attempt++){
    await wait(budget);
    if(budget.aborted)return stopped();
    let status:Status;
    try{status=await providers[id].status(created.taskId,budget);}
    catch(e){
     if(budget.aborted)return stopped();
     if(e instanceof PrimaryError&&e.outcome==='temporary'&&++retries<=3)continue;
     return {state:'outcome_unknown',provider};
    }
    retries=0;
    if(budget.aborted)return stopped();
    if(status.taskId!==created.taskId)return {state:'outcome_unknown',provider};
    if(status.state==='success')return {state:'success',provider,taskId:status.taskId,resultUrl:status.resultUrl};
    if(status.state==='failed'){
     if(id==='primary'&&policy.allowFallback(status.code))break;
     return {state:'failed',provider};
    }
    if(attempt===239)return {state:'outcome_unknown',provider};
   }
  }catch{return stopped();}
 }
 return {state:'failed',provider};
}
