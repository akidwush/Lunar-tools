import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMockCatalogStore} from './supabase-catalog-store.ts';
import type {NewTool} from './catalog-sync.ts';
const row:NewTool={id:'auto-trace',name:'Auto Trace',category_id:'converter',active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1};
const timeout=()=>Object.assign(new Error('fixture'),{name:'TimeoutError'});
for(const [status,code] of [[409,'40001'],[429,'HTTP_ERROR']] as const)test('bounded retry '+code,async()=>{
 let posts=0;const delays:number[]=[];
 const store=createMockCatalogStore(async()=>{posts++;return Response.json({code},{status,headers:status===429?{'Retry-After':'1'}:{}})},async ms=>{delays.push(ms)},()=>0);
 await assert.rejects(store.insert(row),{code});assert.equal(posts,3);assert.deepEqual(delays,status===429?[1000,1000]:[100,200]);
});
for(const [status,code] of [[409,'23503'],[401,'HTTP_ERROR'],[403,'HTTP_ERROR']] as const)test('permanent failure '+status,async()=>{
 let calls=0;const store=createMockCatalogStore(async()=>{calls++;return Response.json({code},{status})},async()=>{assert.fail('retry')});
 await assert.rejects(store.insert(row),{code});assert.equal(calls,1);
});
test('Retry-After above cap stops rather than retrying early',async()=>{
 let calls=0;const store=createMockCatalogStore(async()=>{calls++;return Response.json({}, {status:429,headers:{'Retry-After':'3'}})},async()=>{assert.fail('retry')});
 await assert.rejects(store.insert(row),{status:429});assert.equal(calls,1);
});
for(const scenario of ['before','after','read-failure','other-instance','5xx','exhaustion'])test('ambiguous write '+scenario,async()=>{
 let posts=0,reads=0;let saved=false;const delays:number[]=[];
 const store=createMockCatalogStore(async(_,init)=>{
  assert.ok(init?.signal);
  if(init?.method==='GET'){reads++;if(scenario==='read-failure')throw timeout();return Response.json(saved?[row]:[]);}
  posts++;
  if(saved)return Response.json({code:'23505'},{status:409});
  if(scenario==='after'){saved=true;throw timeout();}
  if(scenario==='5xx'&&posts===1)return Response.json({}, {status:503});
  if(posts===1||scenario==='exhaustion')throw timeout();
  saved=true;return Response.json([row]);
 },async ms=>{delays.push(ms);if(scenario==='other-instance')saved=true},()=>0);
 if(scenario==='read-failure'||scenario==='exhaustion'){
  await assert.rejects(store.insert(row),{code:'INSERT_UNCERTAIN'});assert.equal(posts,scenario==='exhaustion'?3:1);
 }else{
  assert.equal(await store.insert(row),scenario==='after'||scenario==='other-instance'?'existing':'inserted');
  assert.equal(posts,scenario==='after'?1:2);assert.ok(saved);
 }
 assert.ok(reads>=1);assert.ok(delays.length<=2);
});
