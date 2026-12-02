import {buildDigest,verifyCiEvidence,verifyOwnerEvidence,type SignedEvidence} from './release-evidence.ts';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {planCatalogRegistration} from './catalog-sync.ts';
import {implementedTools} from '../server/tools/manifest.ts';
type Target='preview'|'production';
type Plan=Awaited<ReturnType<typeof planCatalogRegistration>>;
type Identity={commit:string;target:Target;artifact:string;originHash:string;gitTree?:string};
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const shaOk=(v:string)=>/^[a-f0-9]{40}$/.test(v);
const hashOk=(v:string)=>/^[a-f0-9]{64}$/.test(v);
export function parseArgs(args:string[]){
 let target:Target|undefined;let json=false;let dry=false;
 for(let i=0;i<args.length;i++){
  const arg=args[i];
  if(arg==='--apply')throw Error('APPLY_BLOCKED');
  if(arg==='--json'&&!json){json=true;continue;}
  if(arg==='--dry-run'&&!dry){dry=true;continue;}
  if(arg==='--target'&&!target){const value=args[++i];if(value!=='preview'&&value!=='production')throw Error('INVALID_TARGET');target=value;continue;}
  throw Error('INVALID_ARGUMENT');
 }
 if(!target)throw Error('TARGET_REQUIRED');
 return {target,json};
}
export function targetIdentity(target:Target,env:NodeJS.ProcessEnv){
 if(env.LUNAR_RELEASE_TARGET!==target)throw Error('TARGET_MISMATCH');
 const expected=target==='preview'?env.LUNAR_PREVIEW_SUPABASE_URL:env.LUNAR_PRODUCTION_SUPABASE_URL;
 try{
  const actual=new URL(env.SUPABASE_URL||'');const bound=new URL(expected||'');
  const valid=(u:URL)=>u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash;
  if(!valid(actual)||!valid(bound)||actual.origin!==bound.origin)throw Error();
  const other=target==='preview'?env.LUNAR_PRODUCTION_SUPABASE_URL:env.LUNAR_PREVIEW_SUPABASE_URL;
  if(!other)throw Error();
  const alternate=new URL(other);
  if(!valid(alternate)||alternate.origin===bound.origin)throw Error();
  return digest(actual.origin);
 }catch{throw Error('TARGET_MISMATCH');}
}
export function makeReleasePlan(identity:Identity,plan:Plan){
 if(!shaOk(identity.commit)||!hashOk(identity.artifact)||!hashOk(identity.originHash))throw Error('INVALID_IDENTITY');
 const body={...identity,registryContractVersions:implementedTools.map(t=>({id:t.id,version:t.contractVersion})),mode:'dry-run',pending:plan.pending,registrations:plan.registrations,existing:plan.existing,orphaned:plan.orphaned,blockers:plan.blockers};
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
export async function runCli(args:string[],env:NodeJS.ProcessEnv,output:(s:string)=>void,dependencies:{plan:()=>Promise<Plan>;commit:()=>string;clean:()=>boolean;artifact:()=>string;gitTree?:()=>string}={plan:planCatalogRegistration,commit:()=>execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(),clean:()=>!execFileSync('git',['status','--porcelain','--untracked-files=all'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(),artifact:()=>buildDigest(),gitTree:()=>execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}){
 let options:ReturnType<typeof parseArgs>;
 try{options=parseArgs(args);}catch(e){output(JSON.stringify({error:e instanceof Error&&['APPLY_BLOCKED','INVALID_TARGET','INVALID_ARGUMENT','TARGET_REQUIRED'].includes(e.message)?e.message:'INVALID_ARGUMENT'}));return 2;}
 try{
  const originHash=targetIdentity(options.target,env);
  if(!dependencies.clean()){output(JSON.stringify({error:'DIRTY_CHECKOUT'}));return 2;}
  const commit=dependencies.commit();const artifact=dependencies.artifact();
  const plan=makeReleasePlan({commit,target:options.target,originHash,artifact,gitTree:dependencies.gitTree?.()},await dependencies.plan());
  if(dependencies.artifact()!==artifact||dependencies.commit()!==commit||!dependencies.clean())throw Error('STALE_PLAN');
  output(options.json?JSON.stringify(plan):['Registration plan (read-only)', 'Commit: '+plan.commit,'Target: '+plan.target,'Artifact SHA-256: '+plan.artifact,'Fingerprint: '+plan.fingerprint,'Pending: '+plan.pending.join(', '),'Proposed registrations: '+JSON.stringify(plan.registrations),'Existing: '+plan.existing.join(', '),'Orphaned: '+plan.orphaned.join(', '),'Blockers: '+plan.blockers.join(', '),'Contract versions: '+JSON.stringify(plan.registryContractVersions)].join('\n'));
  return plan.blockers.length||plan.orphaned.length?1:0;
 }catch{output(JSON.stringify({error:'REGISTRATION_PLAN_UNAVAILABLE'}));return 1;}
}
// Readiness evidence never grants a write capability.
export async function verifyTrustedRelease(saved:ReleasePlan,current:ReleasePlan,runIds:readonly number[],approval:SignedEvidence,env:NodeJS.ProcessEnv){
 if(saved.commit!==current.commit)return 'STALE_COMMIT';
 if(saved.target!==current.target||saved.originHash!==current.originHash)return 'TARGET_MISMATCH';
 if(saved.artifact!==current.artifact)return 'ARTIFACT_CHANGED';
 if(saved.fingerprint!==current.fingerprint)return 'STALE_PLAN';
 if(current.blockers.length||current.orphaned.length)return 'PLAN_BLOCKED';
 if(!await verifyCiEvidence(current.commit,runIds,env.LUNAR_CI_TOKEN||''))return 'CI_REQUIRED';
 if(!verifyOwnerEvidence(current,approval,env.LUNAR_OWNER_ID||'',env.LUNAR_OWNER_PUBLIC_KEY||''))return 'OWNER_APPROVAL_REQUIRED';
 return 'APPLY_BLOCKED';
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.exitCode=await runCli(process.argv.slice(2),process.env,s=>console.log(s));
