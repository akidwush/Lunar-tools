import type {ImageInput,Created,Status} from './providers/primary.ts';
export type ProviderId='primary'|'fallback';
export interface UpscaleProvider{
 create(input:ImageInput,signal:AbortSignal):Promise<Created>;
 status(taskId:string,signal:AbortSignal):Promise<Status>;
}
export type JobResult={state:'success';provider:ProviderId;taskId:string;resultUrl:string}|{state:'failed'|'cancelled'|'outcome_unknown';provider:ProviderId};
// One invocation per logical job. Ownership and deduplication belong to the job store.
// Only explicit terminal provider failure permits switching; exceptions fail closed.
export async function runUpscale(input:ImageInput,providers:Readonly<Record<ProviderId,UpscaleProvider>>,signal:AbortSignal,wait:(signal:AbortSignal)=>Promise<void>):Promise<JobResult>{
 let provider:ProviderId='primary';
 for(const id of ['primary','fallback'] as const){
  provider=id;
  if(signal.aborted)return {state:'cancelled',provider};
  try{
   const created=await providers[id].create(input,signal);
   for(let attempt=0;attempt<240;attempt++){
    await wait(signal);
    if(signal.aborted)return {state:'cancelled',provider};
    const status=await providers[id].status(created.taskId,signal);
    if(signal.aborted)return {state:'cancelled',provider};
    if(status.taskId!==created.taskId)return {state:'outcome_unknown',provider};
    if(status.state==='success')return {state:'success',provider,taskId:status.taskId,resultUrl:status.resultUrl};
    if(status.state==='failed')break;
    if(attempt===239)return {state:'outcome_unknown',provider};
   }
   if(id==='fallback')return {state:'failed',provider};
  }catch{return {state:signal.aborted?'cancelled':'outcome_unknown',provider};}
 }
 return {state:'failed',provider};
}
