import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runCli,makeReleasePlan,validateRelease} from '../../scripts/catalog-release.ts';
const env={LUNAR_RELEASE_TARGET:'preview',SUPABASE_URL:'https://preview.invalid',LUNAR_PREVIEW_SUPABASE_URL:'https://preview.invalid',LUNAR_PRODUCTION_SUPABASE_URL:'https://production.invalid',SUPABASE_SECRET_KEY:'fixture-sensitive'};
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
