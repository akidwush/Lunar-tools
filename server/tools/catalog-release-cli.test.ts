import {implementedTools} from './manifest.ts';
import {test} from 'node:test';
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {runCli,makeReleasePlan,validateRelease,targetIdentity} from '../../scripts/catalog-release.ts';
import {planCatalogRegistration} from '../../scripts/catalog-sync.ts';
const env={LUNAR_RELEASE_TARGET:'preview',SUPABASE_URL:'https://pppppppppppppppppppp.supabase.co',LUNAR_PREVIEW_SUPABASE_URL:'https://pppppppppppppppppppp.supabase.co',LUNAR_PRODUCTION_SUPABASE_URL:'https://qqqqqqqqqqqqqqqqqqqq.supabase.co',SUPABASE_SECRET_KEY:'fixture-sensitive'};
const plan={mode:'dry-run',pending:['auto-trace'],registrations:[{id:'auto-trace',name:'Auto Trace',category_id:'converter',active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1} as const],existing:[],orphaned:[],blockers:[],inserted:[],concurrent:[],failed:[],uncertain:[],notAttempted:['auto-trace']};
const deps={plan:async()=>plan,commit:()=> 'a'.repeat(40),clean:()=>true,artifact:()=> 'b'.repeat(64)};
test('default CLI dry-run returns secret-safe JSON and human output',async()=>{
 for(const args of [['--target','preview','--json'],['--target','preview']]){
 const lines:string[]=[];assert.equal(await runCli(args,env,s=>lines.push(s),deps),0);assert.ok(lines[0].includes('auto-trace'));assert.ok(!lines[0].includes(env.SUPABASE_SECRET_KEY));assert.ok(!lines[0].includes(env.SUPABASE_URL));
 }
});
test('invalid, unknown, missing and apply arguments fail before planning',async()=>{
 for(const args of [[],['--target','wrong'],['--target','preview','--unknown'],['--target','preview','--apply'],['--target','preview','--json','--json']]){
 assert.equal(await runCli(args,env,()=>{}, {...deps,plan:async()=>{assert.fail('unexpected plan')}}),2);
 }
});
test('target mismatch and dirty checkout fail closed',async()=>{
 assert.equal(await runCli(['--target','production'],env,()=>{},deps),1);
 assert.equal(await runCli(['--target','preview'],env,()=>{},{...deps,clean:()=>false}),2);
});
test('production can plan with only its own Supabase project',async()=>{
 const production={LUNAR_RELEASE_TARGET:'production',SUPABASE_URL:env.LUNAR_PRODUCTION_SUPABASE_URL,LUNAR_PRODUCTION_SUPABASE_URL:env.LUNAR_PRODUCTION_SUPABASE_URL};
 const lines:string[]=[];
 assert.equal(await runCli(['--target','production','--json'],production,line=>lines.push(line),deps),0);
 assert.equal(JSON.parse(lines[0]).target,'production');
 assert.equal(targetIdentity('production',production),targetIdentity('production',{...production,LUNAR_PREVIEW_SUPABASE_URL:env.LUNAR_PREVIEW_SUPABASE_URL}));
});
test('preview requires an explicitly separate project and rejects mismatches before planning',async()=>{
 for(const overrides of [
  {LUNAR_PREVIEW_SUPABASE_URL:undefined},
  {LUNAR_PREVIEW_SUPABASE_URL:''},
  {LUNAR_PRODUCTION_SUPABASE_URL:undefined},
  {SUPABASE_URL:env.LUNAR_PRODUCTION_SUPABASE_URL},
  {SUPABASE_URL:'https://preview-alias.invalid',LUNAR_PREVIEW_SUPABASE_URL:'https://preview-alias.invalid'},
  {LUNAR_PRODUCTION_SUPABASE_URL:'https://production-alias.invalid'},
  {SUPABASE_URL:env.LUNAR_PRODUCTION_SUPABASE_URL,LUNAR_PREVIEW_SUPABASE_URL:env.LUNAR_PRODUCTION_SUPABASE_URL.toUpperCase()+':443/'},
 ]){
  const lines:string[]=[];
  assert.equal(await runCli(['--target','preview'],{...env,...overrides},line=>lines.push(line),
   {...deps,plan:async()=>assert.fail('preview attempted to read the catalog')}),1);
  assert.deepEqual(lines.map(line=>JSON.parse(line)),[{error:'REGISTRATION_PLAN_UNAVAILABLE'}]);
 }
});
test('registry blockers and catalog failures return safe nonzero exit',async()=>{
 const lines:string[]=[];
 assert.equal(await runCli(['--target','preview'],env,s=>lines.push(s),{...deps,plan:async()=>({...plan,blockers:['auto-trace:FRONTEND_IMPLEMENTATION_MISSING']})}),1);
 assert.equal(await runCli(['--target','preview'],env,s=>lines.push(s),{...deps,plan:async()=>{throw Error(env.SUPABASE_SECRET_KEY)}}),1);
 assert.ok(lines.every(s=>!s.includes(env.SUPABASE_SECRET_KEY)));
});
test('controlled release rejects stale identity, changed artifact and absent approval',()=>{
 const identity={commit:'a'.repeat(40),target:'preview' as const,artifact:'b'.repeat(64),originHash:'c'.repeat(64)};
 const saved=makeReleasePlan(identity,plan);
 const evidence={ciCommit:identity.commit,ciSuccess:true,ownerApproved:true,approvedFingerprint:saved.fingerprint};
 assert.equal(validateRelease(saved,saved,evidence),'APPLY_BLOCKED');
 assert.equal(validateRelease(saved,saved,{...evidence,ciCommit:'d'.repeat(40)}),'STALE_COMMIT');
 assert.equal(validateRelease(saved,makeReleasePlan({...identity,target:'production'},plan),evidence),'TARGET_MISMATCH');
 assert.equal(validateRelease(saved,makeReleasePlan({...identity,artifact:'d'.repeat(64)},plan),evidence),'ARTIFACT_CHANGED');
 assert.equal(validateRelease(saved,makeReleasePlan(identity,{...plan,pending:[]}),evidence),'STALE_PLAN');
 assert.equal(validateRelease(saved,makeReleasePlan(identity,{...plan,registrations:[{...plan.registrations[0],name:'Changed name'}]}),evidence),'STALE_PLAN');
 assert.equal(validateRelease(saved,saved,{...evidence,ciSuccess:false}),'CI_REQUIRED');
 assert.equal(validateRelease(saved,saved,{...evidence,ownerApproved:false}),'OWNER_APPROVAL_REQUIRED');
});

test('production apply requires signed current plan and exact-commit CI, then inserts only missing inactive rows',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'lunar-release-'));
 const approvalPath=join(dir,'approval.json');
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const releaseEnv={...env,LUNAR_RELEASE_TARGET:'production',LUNAR_PREVIEW_SUPABASE_URL:'',SUPABASE_URL:env.LUNAR_PRODUCTION_SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY:'fixture-public',LUNAR_CI_TOKEN:'test-ci',LUNAR_OWNER_ID:'fixture-owner',LUNAR_OWNER_PUBLIC_KEY:publicKey.export({type:'spki',format:'pem'}).toString()};
 const releaseDeps={...deps,plan:planCatalogRegistration};
 const args=['--target','production','--apply',approvalPath,'--ci-run','1','--ci-run','2'];
 const existing={id:'auto-trace',category_id:'converter',active:true,access_policy:'vvip'};
 const stored:Record<string,unknown>[]=[existing,...implementedTools.slice(2).map(t=>({id:t.id,category_id:t.registration.categoryId}))];
 const writes:unknown[]=[];
 let ciSuccess=false;
 let changeDuringCi=false;
 const original=globalThis.fetch;
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));
  if(url.hostname==='api.github.com'){
   const id=Number(url.pathname.split('/').at(-1));
   if(id===2&&changeDuringCi)stored.push({id:'image-upscale',category_id:'tools'});
   return Response.json({id,repository:{full_name:'akidwush/Lunar-tools'},head_sha:deps.commit(),status:'completed',conclusion:ciSuccess?'success':'failure',path:id===1?'.github/workflows/core-check.yml':'.github/workflows/browser-check.yml'});
  }
  assert.equal(url.origin,releaseEnv.SUPABASE_URL);
  if(init?.method==='POST'){
   assert.equal(url.pathname,'/rest/v1/tools');
   assert.equal(typeof init.body,'string');
   const row:unknown=JSON.parse(String(init.body));writes.push(row);
   assert.ok(row&&typeof row==='object');
   stored.push(Object.fromEntries(Object.entries(row)));
   return Response.json([row]);
  }
  assert.equal(init?.method,'GET');
  return Response.json(url.searchParams.has('id')?[]:url.pathname.endsWith('/categories')?[{id:'converter',active:true},{id:'eksternal',active:true},{id:'tools',active:true}]:stored);
 };
 try{
  const candidate=makeReleasePlan({commit:deps.commit(),target:'production',artifact:deps.artifact(),originHash:targetIdentity('production',releaseEnv)},await planCatalogRegistration(releaseEnv));
  const evidence={repository:'akidwush/Lunar-tools',subject:releaseEnv.LUNAR_OWNER_ID,commit:candidate.commit,target:candidate.target,artifact:candidate.artifact,fingerprint:candidate.fingerprint,expiresAt:Date.now()+60000};
  const signature=sign(null,Buffer.from(JSON.stringify(['lunar-owner-approval-v1',evidence.repository,evidence.subject,evidence.commit,evidence.target,evidence.artifact,evidence.fingerprint,evidence.expiresAt])),privateKey).toString('base64');
  const run=async(expected:string)=>{
   const lines:string[]=[];
   const code=await runCli(args,releaseEnv,line=>lines.push(line),releaseDeps);
   assert.equal(code,expected?1:0);
   if(expected)assert.equal(JSON.parse(lines[0]).error,expected);
  };
  writeFileSync(approvalPath,JSON.stringify({...evidence,signature:'invalid'}));
  await run('OWNER_APPROVAL_REQUIRED');
  writeFileSync(approvalPath,JSON.stringify({...evidence,signature}));
  await run('CI_REQUIRED');
  ciSuccess=true;
  changeDuringCi=true;
  await run('STALE_PLAN');
  stored.pop();
  changeDuringCi=false;
  assert.deepEqual(writes,[]);
  await run('');
  assert.deepEqual(writes,[{id:'image-upscale',name:'Perbesar Gambar 4x',category_id:'tools',active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1}]);
  assert.deepEqual(stored[0],existing);
  await run('OWNER_APPROVAL_REQUIRED');
  assert.equal(writes.length,1);
 }finally{
  globalThis.fetch=original;
  rmSync(dir,{recursive:true,force:true});
 }
});
