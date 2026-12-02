import {JobStore,type ValidatedResult} from './jobs.ts';
import {runUpscale,type ExecutionPolicy,type ProviderId,type UpscaleProvider} from './orchestrator.ts';
import type {ImageInput} from './providers/primary.ts';
type Dependencies={
 providers:Readonly<Record<ProviderId,UpscaleProvider>>;
 validateInput:(input:ImageInput,signal:AbortSignal)=>Promise<void>;
 validateResult:(url:string,input:ImageInput,signal:AbortSignal)=>Promise<ValidatedResult>;
 wait:(signal:AbortSignal)=>Promise<void>;
 policy:ExecutionPolicy;
};
export function createUpscaleEngine(deps:Dependencies,store=new JobStore()){
 async function create(owner:string,input:ImageInput,signal:AbortSignal){
  signal.throwIfAborted();
  const snapshot={...input,bytes:input.bytes.slice()};
  await deps.validateInput(snapshot,signal);
  signal.throwIfAborted();
  const job=store.submit(owner,snapshot);
  if(job.duplicate)return {id:job.id,duplicate:true};
  const budget=AbortSignal.any([signal,job.signal,AbortSignal.timeout(deps.policy.deadlineMs)]);
  try{
   const result=await runUpscale(snapshot,deps.providers,budget,deps.wait,{...deps.policy,onTask:(provider,taskId)=>store.bindTask(owner,job.id,provider,taskId)});
   if(result.state==='success'){
    const image=await deps.validateResult(result.resultUrl,snapshot,budget);
    budget.throwIfAborted();
    if(image.width!==snapshot.width*snapshot.scale||image.height!==snapshot.height*snapshot.scale)throw Error('UPSCALE_DIMENSION_MISMATCH');
    store.finish(owner,job.id,{state:'success',result:image});
   }else store.finish(owner,job.id,{state:result.state});
  }catch{
   try{store.finish(owner,job.id,{state:budget.aborted?'outcome_unknown':'failed'});}catch{/* expired job is inaccessible */}
  }
  return {id:job.id,duplicate:false};
 }
 return {create,status:(owner:string,id:string)=>store.read(owner,id),cancel:(owner:string,id:string)=>store.cancel(owner,id)};
}
// Internal engine only. Requires authorized providers, trusted transport, real decoders and execution gate.
