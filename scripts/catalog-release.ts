import {buildDigest,verifyCiEvidence,verifyOwnerEvidence} from './release-evidence.ts';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {planCatalogRegistration,syncCatalog} from './catalog-sync.ts';
import {createApprovedCatalogStore} from '../server/tools/supabase-catalog-store.ts';
import {implementedTools} from '../server/tools/manifest.ts';
type Target='preview'|'production';
type Plan=Awaited<ReturnType<typeof planCatalogRegistration>>;
type Identity={commit:string;target:Target;artifact:string;originHash:string;gitTree?:string};
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const shaOk=(v:string)=>/^[a-f0-9]{40}$/.test(v);
const hashOk=(v:string)=>/^[a-f0-9]{64}$/.test(v);
export function parseArgs(args:string[]){
 let target:Target|undefined;let json=false;let dry=false;let approvalFile:string|undefined;const runIds:number[]=[];
 for(let i=0;i<args.length;i++){
  const arg=args[i];
  if(arg==='--apply'&&!approvalFile){
   const value=args[++i];if(!value||value.startsWith('--'))throw Error('INVALID_ARGUMENT');
   approvalFile=value;continue;
  }
  if(arg==='--ci-run'){
   const value=args[++i];const id=Number(value);
   if(!/^[1-9][0-9]*$/.test(value)||!Number.isSafeInteger(id)||runIds.includes(id)||runIds.length===2)throw Error('INVALID_ARGUMENT');
   runIds.push(id);continue;
  }
  if(arg==='--json'&&!json){json=true;continue;}
  if(arg==='--dry-run'&&!dry){dry=true;continue;}
  if(arg==='--target'&&!target){const value=args[++i];if(value!=='preview'&&value!=='production')throw Error('INVALID_TARGET');target=value;continue;}
  throw Error('INVALID_ARGUMENT');
 }
 if(!target)throw Error('TARGET_REQUIRED');
 if(approvalFile ? dry||runIds.length!==2 : runIds.length!==0)throw Error('INVALID_ARGUMENT');
 return {target,json,approvalFile,runIds};
}
export function targetIdentity(target:Target,env:NodeJS.ProcessEnv){
 if(env.LUNAR_RELEASE_TARGET!==target)throw Error('TARGET_MISMATCH');
 const origin=(value:string|undefined)=>{
  const url=new URL(value||'');
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error();
  return url.origin;
 };
 try{
  const actual=origin(env.SUPABASE_URL);
  const production=origin(env.LUNAR_PRODUCTION_SUPABASE_URL);
  if(target==='production'){
   if(actual!==production)throw Error();
  }else{
   const preview=origin(env.LUNAR_PREVIEW_SUPABASE_URL);
   // Use project origins for comparison so a custom domain cannot hide a shared project.
   const projectOrigin=/^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
   if(actual!==preview||preview===production||!projectOrigin.test(preview)||!projectOrigin.test(production))throw Error();
  }
  return digest(actual);
 }catch{throw Error('TARGET_MISMATCH');}
}
export function makeReleasePlan(identity:Identity,plan:Plan){
 if(!shaOk(identity.commit)||!hashOk(identity.artifact)||!hashOk(identity.originHash))throw Error('INVALID_IDENTITY');
 const body={commit:identity.commit,target:identity.target,originHash:identity.originHash,artifact:identity.artifact,gitTree:identity.gitTree,registryContractVersions:implementedTools.map(t=>({id:t.id,version:t.contractVersion})),mode:'dry-run',pending:plan.pending,registrations:plan.registrations,existing:plan.existing,orphaned:plan.orphaned,blockers:plan.blockers};
 return {...body,fingerprint:digest(body)};
}
type ReleasePlan=ReturnType<typeof makeReleasePlan>;
 // Pure fixture validation only. No approval token or write capability is issued.
export function validateRelease(saved:ReleasePlan,current:ReleasePlan,evidence:{ciCommit:string;ciSuccess:boolean;ownerApproved:boolean;approvedFingerprint:string}){
 if(saved.commit!==current.commit||evidence.ciCommit!==current.commit)return 'STALE_COMMIT';
 if(saved.target!==current.target||saved.originHash!==current.originHash)return 'TARGET_MISMATCH';
 if(saved.artifact!==current.artifact)return 'ARTIFACT_CHANGED';
 if(saved.fingerprint!==current.fingerprint)return 'STALE_PLAN';
 if(current.blockers.length||current.orphaned.length)return 'PLAN_BLOCKED';
 if(!evidence.ciSuccess)return 'CI_REQUIRED';
 if(!evidence.ownerApproved||evidence.approvedFingerprint!==current.fingerprint)return 'OWNER_APPROVAL_REQUIRED';
 return 'APPLY_BLOCKED';
}
export async function runCli(args:string[],env:NodeJS.ProcessEnv,output:(s:string)=>void,dependencies:{plan:(env:NodeJS.ProcessEnv)=>Promise<Plan>;commit:()=>string;clean:()=>boolean;artifact:()=>string;gitTree?:()=>string}={plan:planCatalogRegistration,commit:()=>execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(),clean:()=>!execFileSync('git',['status','--porcelain','--untracked-files=all'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(),artifact:()=>buildDigest(),gitTree:()=>execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}){
 let options:ReturnType<typeof parseArgs>;
 try{options=parseArgs(args);}catch(e){output(JSON.stringify({error:e instanceof Error&&['INVALID_TARGET','INVALID_ARGUMENT','TARGET_REQUIRED'].includes(e.message)?e.message:'INVALID_ARGUMENT'}));return 2;}
 try{
  const releaseEnv={...env};
  const originHash=targetIdentity(options.target,releaseEnv);
  if(!dependencies.clean()){output(JSON.stringify({error:'DIRTY_CHECKOUT'}));return 2;}
  const commit=dependencies.commit();const artifact=dependencies.artifact();
  const identity={commit,target:options.target,originHash,artifact,gitTree:dependencies.gitTree?.()};
  const currentPlan=async()=>makeReleasePlan(identity,await dependencies.plan(releaseEnv));
  const unchanged=()=>dependencies.artifact()===artifact&&dependencies.commit()===commit&&dependencies.clean();
  const plan=await currentPlan();
  if(!unchanged())throw Error('STALE_PLAN');
  if(options.approvalFile){
   const reject=(error:string)=>{output(JSON.stringify({error}));return 1;};
   let approval:unknown;
   try{approval=JSON.parse(readFileSync(options.approvalFile,'utf8'));}catch{return reject('OWNER_APPROVAL_REQUIRED');}
   const approved=()=>verifyOwnerEvidence(plan,approval,releaseEnv.LUNAR_OWNER_ID||'',releaseEnv.LUNAR_OWNER_PUBLIC_KEY||'');
   if(plan.blockers.length||plan.orphaned.length)return reject('PLAN_BLOCKED');
   if(!approved()||!approval||typeof approval!=='object'||!('expiresAt' in approval)||typeof approval.expiresAt!=='number')return reject('OWNER_APPROVAL_REQUIRED');
   if(!await verifyCiEvidence(plan.commit,options.runIds,releaseEnv.LUNAR_CI_TOKEN||''))return reject('CI_REQUIRED');
   if((await currentPlan()).fingerprint!==plan.fingerprint||!unchanged())return reject('STALE_PLAN');
   if(!approved())return reject('OWNER_APPROVAL_REQUIRED');
   const store=createApprovedCatalogStore(releaseEnv,plan.registrations,approval.expiresAt);
   const result=await syncCatalog(store,true);
   output(JSON.stringify({...result,approvedFingerprint:plan.fingerprint,target:plan.target,commit:plan.commit}));
   return result.blockers.length?1:0;
  }
  output(options.json?JSON.stringify(plan):['Registration plan (read-only)', 'Commit: '+plan.commit,'Target: '+plan.target,'Artifact SHA-256: '+plan.artifact,'Fingerprint: '+plan.fingerprint,'Pending: '+plan.pending.join(', '),'Proposed registrations: '+JSON.stringify(plan.registrations),'Existing: '+plan.existing.join(', '),'Orphaned: '+plan.orphaned.join(', '),'Blockers: '+plan.blockers.join(', '),'Contract versions: '+JSON.stringify(plan.registryContractVersions)].join('\n'));
  return plan.blockers.length||plan.orphaned.length?1:0;
 }catch{output(JSON.stringify({error:'REGISTRATION_PLAN_UNAVAILABLE'}));return 1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.exitCode=await runCli(process.argv.slice(2),process.env,s=>console.log(s));
