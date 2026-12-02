import {createHash,verify,createPublicKey} from 'node:crypto';
import {readdirSync,readFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
export function buildDigest(root=process.cwd()){
 const hash=createHash('sha256');let count=0;
 function walk(path:string,name:string){
  const stat=lstatSync(path);
  if(stat.isSymbolicLink())throw Error('INVALID_ARTIFACT');
  if(stat.isDirectory()){const entries=readdirSync(path).sort();if(!entries.length)throw Error('EMPTY_ARTIFACT');for(const entry of entries)walk(join(path,entry),name+'/'+entry);return;}
  if(!stat.isFile())throw Error('INVALID_ARTIFACT');
  const bytes=readFileSync(path);hash.update(JSON.stringify([name,bytes.length,createHash('sha256').update(bytes).digest('hex')]));count++;
 }
 for(const dir of ['dist','build-server'])walk(join(root,dir),dir);
 if(!count)throw Error('EMPTY_ARTIFACT');
 return hash.digest('hex');
}
export type ReleaseBinding={commit:string;target:string;artifact:string;fingerprint:string};
export type SignedEvidence={repository:string;commit:string;target:string;artifact:string;fingerprint:string;subject:string;expiresAt:number;signature:string};
export function verifyOwnerEvidence(binding:ReleaseBinding,input:unknown,owner:string,publicKey:string,now=Date.now()){
 try{
  if(!input||typeof input!=='object')return false;
  const evidence:Record<string,unknown>=Object.fromEntries(Object.entries(input));
  if(typeof evidence.signature!=='string'||typeof evidence.expiresAt!=='number')return false;
  if(!owner||!publicKey||evidence.repository!=='akidwush/Lunar-tools'||evidence.subject!==owner||evidence.commit!==binding.commit||evidence.target!==binding.target||evidence.artifact!==binding.artifact||evidence.fingerprint!==binding.fingerprint||!Number.isSafeInteger(evidence.expiresAt)||evidence.expiresAt<=now||evidence.expiresAt-now>86400000)return false;
  const key=createPublicKey(publicKey);if(key.asymmetricKeyType!=='ed25519')return false;
  const message=JSON.stringify(['lunar-owner-approval-v1',evidence.repository,evidence.subject,evidence.commit,evidence.target,evidence.artifact,evidence.fingerprint,evidence.expiresAt]);
  return verify(null,Buffer.from(message),key,Buffer.from(evidence.signature,'base64'));
 }catch{return false;}
}
export async function verifyCiEvidence(commit:string,runIds:readonly number[],token:string,request:typeof fetch=fetch){
 if(!token||! /^[a-f0-9]{40}$/.test(commit)||runIds.length!==2||new Set(runIds).size!==2)return false;
 try{
  const paths=new Set<string>();
  for(const id of runIds){
   if(!Number.isSafeInteger(id)||id<=0)return false;
   const response=await request('https://api.github.com/repos/akidwush/Lunar-tools/actions/runs/'+id,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!response.ok)return false;
   const row:unknown=await response.json();
   if(!row||typeof row!=='object'||!('id'in row)||row.id!==id||!('head_sha'in row)||row.head_sha!==commit||!('status'in row)||row.status!=='completed'||!('conclusion'in row)||row.conclusion!=='success'||!('path'in row)||typeof row.path!=='string'||!('repository'in row)||!row.repository||typeof row.repository!=='object'||!('full_name'in row.repository)||row.repository.full_name!=='akidwush/Lunar-tools')return false;
   paths.add(row.path);
  }
  return paths.has('.github/workflows/core-check.yml')&&paths.has('.github/workflows/browser-check.yml');
 }catch{return false;}
}
