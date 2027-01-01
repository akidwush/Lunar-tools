import {implementedTools} from './tools/manifest.ts';
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import type {Server,ServerResponse} from 'node:http';
import type {AddressInfo} from 'node:net';
import type {ChildProcess} from 'node:child_process';
import {spawn,execFileSync} from 'node:child_process';
import {createServer as createTlsServer} from 'node:https';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
let tlsDir:string|undefined;

let upstream: Server|undefined;
let child: ChildProcess|undefined;
let port=0,upstreamPort=0;
const id='11111111-2222-4333-8444-555555555555';
const otherId='66666666-7777-4888-8999-000000000000';
let tool={id:'auto-trace',name:'Auto Trace',category_id:'converter',access_policy:'member',active:true,maintenance:false};
let category={id:'converter',name:'Converter',active:true};
let catalogRows: (typeof tool)[] | undefined;
type ManagedTool=typeof tool&{sort_order:number;version:number;maintenance_message:string};
let syncFixture:{tools:ManagedTool[];categories:(typeof category)[];audited:string[];failId?:string;
 beforeSave?:(id:string)=>Promise<void>}|undefined;
let adminActive=false;
let authority='super_admin';
let ownerCount=1;
let profile:{id:string;suspended:boolean;vvip_until:string|null}={id,suspended:false,vvip_until:null};
const otherProfile={id:otherId,suspended:false,vvip_until:null};
async function listen(server:Server,requestedPort=0):Promise<number>{
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(requestedPort,'127.0.0.1',()=>resolve())});
 const address=server.address();
 if(!address||typeof address==='string')throw Error('NO_TCP_PORT');
 return (address as AddressInfo).port;
}
async function freePort(){const temporary=createServer();const n=await listen(temporary);await new Promise<void>(resolve=>temporary.close(()=>resolve()));return n}
function json(res:ServerResponse,status:number,data:unknown){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
before(async()=>{
 tlsDir=mkdtempSync(join(tmpdir(),'lunar-test-tls-'));
 const key=join(tlsDir,'key.pem'),cert=join(tlsDir,'cert.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'});
 upstream=createTlsServer({key:readFileSync(key),cert:readFileSync(cert)},async(req,res)=>{
  const url=new URL(req.url||'/','http://127.0.0.1');
  if(url.pathname==='/auth/v1/user'){
   if(req.headers.authorization!=='Bearer session-member')return json(res,401,{error:'invalid_session'});
   return json(res,200,{id,email:'test@example.invalid',is_anonymous:false});
  }
  if(url.pathname==='/auth/v1/admin/users'){
   if(req.headers.apikey!=='sb_secret_test')return json(res,403,{error:'secret_required'});
   const all=[{id,email:'owner@example.invalid'},{id:otherId,email:'member@example.invalid'}];
   const page=Number(url.searchParams.get('page')||1),size=Number(url.searchParams.get('per_page')||50);
   return json(res,200,{users:all.slice((page-1)*size,page*size)});
  }
  if(url.pathname==='/rest/v1/website_settings')return json(res,404,{code:'PGRST205'});
  if(url.pathname==='/rest/v1/profiles')return json(res,200,url.searchParams.get('id')?.startsWith('in.')?[profile,otherProfile]:[profile]);
  if(url.pathname==='/rest/v1/admin_users'){
   const admins=adminActive?[{user_id:id,active:true,authority}]:[];
   if(url.searchParams.get('authority')==='eq.super_admin'&&ownerCount===2)admins.push({user_id:otherId,active:true,authority:'super_admin'});
   return json(res,200,admins);
  }
  if(url.pathname==='/rest/v1/tools'){
   const selectedId=url.searchParams.get('id');
   const activeOnly=url.searchParams.get('active')==='eq.true';
   const rows=syncFixture?.tools??catalogRows??[tool];
   return json(res,200,[...rows].sort((a,b)=>a.id.localeCompare(b.id)).filter(row=>
    (!selectedId||selectedId==='eq.'+row.id||(selectedId.startsWith('gt.')&&row.id>selectedId.slice(3)))&&(!activeOnly||row.active)));
  }
  if(url.pathname==='/rest/v1/rpc/save_tool'){
   const fixture=syncFixture;
   if(!fixture)return json(res,200,{ok:true});
   const chunks:Buffer[]=[];
   for await(const chunk of req)chunks.push(chunk);
   const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(input.p_actor!==id||!adminActive)return json(res,403,{code:'42501'});
   await fixture.beforeSave?.(input.p_id);
   if(fixture.failId===input.p_id)return json(res,400,{code:'22023'});
   const index=fixture.tools.findIndex(row=>row.id===input.p_id);
   if((fixture.tools[index]?.version??0)!==input.p_version)return json(res,409,{code:'40001'});
   const row={id:input.p_id,name:input.p_name,category_id:input.p_category,access_policy:input.p_policy,
    active:input.p_active,maintenance:input.p_maintenance,maintenance_message:input.p_message,sort_order:input.p_order,version:input.p_version+1};
   if(index===-1)fixture.tools.push(row);
   else fixture.tools[index]=row;
   fixture.audited.push(row.id);
   return json(res,200,row);
  }
  if(url.pathname==='/rest/v1/rpc/manage_user')return json(res,200,{ok:true});
  if(url.pathname==='/rest/v1/categories'){
   const selectedId=url.searchParams.get('id');
   const rows=syncFixture?.categories??[category];
   return json(res,200,[...rows].sort((a,b)=>a.id.localeCompare(b.id)).filter(row=>
    (!selectedId||selectedId==='eq.'+row.id||(selectedId.startsWith('gt.')&&row.id>selectedId.slice(3)))));
  }
  return json(res,404,{error:'unknown'});
 });
 upstreamPort=await listen(upstream);
 port=await freePort();
 const origin='http://127.0.0.1:'+port;
 child=spawn(process.execPath,[process.env.LUNAR_TEST_ENTRY||'server/index.ts'],{cwd:process.cwd(),env:{...process.env,PORT:String(port),NODE_EXTRA_CA_CERTS:cert,SUPABASE_URL:'https://127.0.0.1:'+upstreamPort,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SECRET_KEY:'sb_secret_test',APP_ORIGIN:origin,AUTO_TRACE_COLOR_PROVIDER_ENABLED:'false',TRUST_PROXY:'false',PLACEHOLDER_PROMPT_PROVIDER_AUTHORIZED:undefined},stdio:['ignore','pipe','pipe']});
 let errors='';child.stderr?.on('data',(d:Buffer)=>{errors+=String(d)});
 let ready=false;
 for(let i=0;i<70;i++){
  if(child.exitCode!==null)break;
  try{const r=await fetch(origin+'/api/health');if(r.status===200){ready=true;break}}catch{}
  await new Promise(resolve=>setTimeout(resolve,75));
 }
 if(!ready)throw Error('API failed to start: '+errors.slice(0,500));
});
after(async()=>{
 if(child&&child.exitCode===null){
  child.kill('SIGTERM');
  await Promise.race([new Promise<void>(resolve=>child!.once('exit',()=>resolve())),new Promise<void>(resolve=>setTimeout(resolve,1500))]);
 }
 if(upstream)await new Promise<void>(resolve=>upstream!.close(()=>resolve()));
 if(tlsDir)rmSync(tlsDir,{recursive:true,force:true});
});
const call=(path:string,{member=false,post=false}:{member?:boolean;post?:boolean}={})=>fetch('http://127.0.0.1:'+port+path,{method:post?'POST':'GET',headers:{...(member?{cookie:'__Host-lunar=session-member'}:{}),...(post?{'content-type':'application/json',origin:'http://127.0.0.1:'+port}:{})},body:post?JSON.stringify({action:'color-trace',image:'invalid'}):undefined});
test('guest denied and member allowed by the actual HTTP authorization gate',async()=>{
 tool={...tool,access_policy:'member',active:true,maintenance:false};
 category={...category,active:true};profile={...profile,suspended:false,vvip_until:null};
 let response=await call('/api/tools/auto-trace');
 assert.equal(response.status,403);
 response=await call('/api/tools/auto-trace',{member:true});
 assert.equal(response.status,200);
 assert.equal((await response.json()).allowed,true);
});
test('a suspended member cannot execute and maintenance blocks members',async()=>{
 profile={...profile,suspended:true};
 let response=await call('/api/tools/auto-trace',{member:true});
 assert.equal(response.status,403);
 profile={...profile,suspended:false};
 tool={...tool,maintenance:true};
 response=await call('/api/tools/auto-trace',{member:true});
 assert.equal(response.status,503);
 assert.equal((await response.json()).error,'TOOL_MAINTENANCE');
 tool={...tool,maintenance:false};
});
test('execution has separate policy gate and never calls disabled provider',async()=>{
 tool={...tool,access_policy:'member',active:true,maintenance:false};
 let response=await call('/api/tools/auto-trace/execute',{post:true});
 assert.equal(response.status,403);
 response=await call('/api/tools/auto-trace/execute',{member:true,post:true});
 assert.equal(response.status,503);
 assert.equal((await response.json()).error,'COLOR_PROVIDER_DISABLED');
});
test('anonymous cannot read admin API',async()=>{
 const response=await call('/api/admin/catalog');
 assert.equal(response.status,401);
});

test('Space Explorer uses the same HTTP entitlement and validates before NASA requests',async()=>{
 const original=tool;
 try{
  tool={...tool,id:'space-explorer',active:true,access_policy:'member',maintenance:false};
  const url='/api/tools/space-explorer/execute';
  assert.equal((await call(url,{post:true})).status,403);
  assert.equal((await call(url,{member:true,post:true})).status,400);
  const config=await call('/api/tools/space-explorer/config',{member:true});
  assert.equal(config.status,200);
  assert.equal((await config.json()).provider,'NASA Image and Video Library');
 }finally{tool=original;}
});

test('IP and ASN Intelligence uses Member policy and rejects nonpublic input before upstream',async()=>{
 const original=tool;
 const path='/api/tools/ip-asn-intelligence';
 const send=(query:string,member=true)=>fetch('http://127.0.0.1:'+port+path+'/execute',{
  method:'POST',headers:{origin:'http://127.0.0.1:'+port,'content-type':'application/json',
   ...(member?{cookie:'__Host-lunar=session-member'}:{})},body:JSON.stringify({query})
 });
 try{
  tool={...tool,id:'ip-asn-intelligence',active:true,access_policy:'member',maintenance:false};
  assert.equal((await send('AS1205',false)).status,403);
  assert.equal((await call(path+'/config',{member:true})).status,200);
  tool.active=false;
  assert.equal((await send('AS1205')).status,403);
  tool.active=true;tool.maintenance=true;
  assert.equal((await send('AS1205')).status,503);
  tool.maintenance=false;
  for(let attempt=0;attempt<3;attempt++){
   const rejected=await send('169.254.169.254');
   assert.equal(rejected.status,400);
   assert.equal((await rejected.json()).error,'INVALID_PUBLIC_NETWORK_RESOURCE');
  }
  assert.equal((await send('169.254.169.254')).status,429);
 }finally{tool=original;}
});

test('registry rejects unknown tools and exposes implemented IDs to admin',async()=>{
 const original=tool;
 tool={...tool,id:'missing-engine',active:true};
 try{
  const catalog=await call('/api/catalog');
  assert.equal(catalog.status,200);
  assert.deepEqual((await catalog.json()).tools,[]);
  assert.equal((await call('/api/tools/missing-engine')).status,404);
  assert.equal((await call('/api/tools/missing-engine/config',{member:true})).status,404);
  assert.equal((await call('/api/tools/missing-engine/execute',{member:true,post:true})).status,404);
  adminActive=true;
  const response=await call('/api/admin/catalog',{member:true});
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).implementations,implementedTools.map(({id,name})=>({id,name})));
  const save=(id:string,version=1)=>fetch('http://127.0.0.1:'+port+'/api/admin/tools',{method:'POST',headers:{cookie:'__Host-lunar=session-member','content-type':'application/json',origin:'http://127.0.0.1:'+port},body:JSON.stringify({id,name:'Tool',category_id:'converter',access_policy:'guest',active:true,maintenance:false,maintenance_message:'',sort_order:10,version})});
  const denied=await save('missing-engine');
  assert.equal(denied.status,400);
  assert.equal((await denied.json()).error,'TOOL_NOT_IMPLEMENTED');
  assert.equal((await save('auto-trace',0)).status,400);
  assert.equal((await save('auto-trace')).status,200);
 }finally{tool=original;adminActive=false;}
});

const liveLikeTools:ManagedTool[]=[
 {id:'auto-trace',name:'Auto Trace',category_id:'tools',access_policy:'vvip',active:true,maintenance:false,maintenance_message:'',sort_order:0,version:1},
 {id:'image-upscale',name:'Perbesar Gambar 4x',category_id:'eksternal',access_policy:'member',active:true,maintenance:false,maintenance_message:'',sort_order:1,version:3},
];
function startSyncFixture(){
 adminActive=true;
 syncFixture={
  tools:structuredClone(liveLikeTools),
  categories:[{id:'tools',name:'Tools',active:true},{id:'converter',name:'Converter',active:true},{id:'eksternal',name:'Eksternal',active:true}],
  audited:[],
 };
 return syncFixture;
}
function stopSyncFixture(){
 syncFixture=undefined;
 authority='super_admin';
 ownerCount=1;
 adminActive=false;
}
const appOrigin=()=> 'http://127.0.0.1:'+port;
const syncPath='/api/admin/catalog-sync';
function confirmSync(body:unknown,origin:string|null=appOrigin(),member=true){
 return fetch(appOrigin()+syncPath,{method:'POST',headers:{
  ...(member?{cookie:'__Host-lunar=session-member'}:{}),
  ...(origin?{origin}:{}),'content-type':'application/json',
 },body:JSON.stringify(body)});
}

test('catalog sync requires the unique owner and permits same-origin confirmations only',async()=>{
 const fixture=startSyncFixture();
 try{
  assert.equal((await call(syncPath)).status,401);
  assert.equal((await confirmSync({},appOrigin(),false)).status,401);
  adminActive=false;
  assert.equal((await call(syncPath,{member:true})).status,403);
  adminActive=true;
  authority='admin';
  assert.equal((await call(syncPath,{member:true})).status,403);
  assert.equal((await confirmSync({})).status,403);
  authority='super_admin';
  ownerCount=2;
  assert.equal((await call(syncPath,{member:true})).status,403);
  ownerCount=1;
  profile={...profile,suspended:true};
  assert.equal((await confirmSync({})).status,403);
  profile={...profile,suspended:false};
  const preview=await call(syncPath,{member:true});
  assert.equal(preview.status,200);
  const {approval}=await preview.json();
  for(const origin of [null,'https://outside.example.invalid']){
   const denied=await confirmSync(approval,origin);
   assert.equal(denied.status,403);
   assert.equal((await denied.json()).error,'ORIGIN_REJECTED');
  }
  assert.equal((await confirmSync({...approval,id:'arbitrary'})).status,400);
  const forged=await confirmSync({...approval,confirmation:'0'.repeat(64)});
  assert.equal(forged.status,409);
  assert.deepEqual(fixture.audited,[]);
 }finally{profile={...profile,suspended:false};stopSyncFixture();}
});

test('owner previews and registers only missing inactive tools with audit, rejects stale and replayed plans',async()=>{
 const fixture=startSyncFixture();
 try{
  const preview=async()=> (await call(syncPath,{member:true})).json();
  const initial=await preview();
  assert.equal(initial.registrations.length,implementedTools.length-2);
  assert.deepEqual(initial.blockers,[]);
  assert.deepEqual(fixture.tools,liveLikeTools);
  assert.deepEqual(fixture.audited,[]);
  fixture.categories[0].active=false;
  const stale=await confirmSync(initial.approval);
  assert.equal(stale.status,409);
  assert.equal((await stale.json()).error,'CATALOG_PLAN_STALE');
  assert.deepEqual(fixture.tools,liveLikeTools);
  const updated=await preview();
  const confirmed=await confirmSync(updated.approval);
  assert.equal(confirmed.status,200);
  const ids=implementedTools.filter(tool=>!liveLikeTools.some(row=>row.id===tool.id)).map(tool=>tool.id);
  assert.deepEqual((await confirmed.json()).results,ids.map(id=>({id,status:'inserted'})));
  assert.deepEqual(fixture.tools.slice(0,2),liveLikeTools);
  assert.equal(fixture.tools.length,implementedTools.length);
  assert.ok(fixture.tools.slice(2).every(row=>!row.active&&row.access_policy==='member'&&row.version===1));
  assert.deepEqual(fixture.audited,ids);
  assert.equal(fixture.tools.find(row=>row.id==='ai-image')?.category_id,'tools');
  assert.equal((await confirmSync(updated.approval)).status,409);
  const refreshed=await preview();
  assert.equal(refreshed.approval,null);
  assert.deepEqual(refreshed.registrations,[]);
  assert.equal((await call('/api/tools/motion-2d',{member:true})).status,403);
 }finally{stopSyncFixture();}
});

test('owner sync and editor toggle a new tool while active cards stay visible to every membership',async()=>{
 const fixture=startSyncFixture();
 const id='ocr-intel';
 const path='/api/tools/'+id;
 const catalog=async(member:boolean)=>{
  const response=await call('/api/catalog',{member});
  assert.equal(response.status,200);
  return (await response.json()).tools as {id:string;allowed:boolean}[];
 };
 const originalProfile=profile;
 try{
  const {approval}=await (await call(syncPath,{member:true})).json();
  assert.equal((await confirmSync(approval)).status,200);
  const pending=fixture.tools.find(row=>row.id===id);
  assert.ok(pending);
  assert.equal(pending.active,false);
  assert.equal(pending.access_policy,'member');
  assert.equal((await catalog(false)).some(row=>row.id===id),false);

  const edit=(row:ManagedTool,active:boolean)=>fetch(appOrigin()+'/api/admin/tools',{
   method:'POST',headers:{cookie:'__Host-lunar=session-member','content-type':'application/json',origin:appOrigin()},
   body:JSON.stringify({...row,active})
  });
  assert.equal((await edit(pending,true)).status,200);
  adminActive=false;
  const guest=await catalog(false);
  const member=await catalog(true);
  profile={...profile,vvip_until:'2099-01-01T00:00:00.000Z'};
  const vip=await catalog(true);
  assert.deepEqual(guest.map(row=>row.id),member.map(row=>row.id));
  assert.deepEqual(member.map(row=>row.id),vip.map(row=>row.id));
  assert.deepEqual([guest,member,vip].map(items=>items.find(row=>row.id===id)?.allowed),[false,true,true]);
  assert.equal((await call(path)).status,403);
  assert.equal((await call(path,{member:true})).status,200);

  adminActive=true;
  const active=fixture.tools.find(row=>row.id===id);
  assert.ok(active?.active);
  assert.equal((await edit(active,false)).status,200);
  assert.equal((await catalog(false)).some(row=>row.id===id),false);
  assert.equal((await call(path,{member:true})).status,403);
  const after=await (await call(syncPath,{member:true})).json();
  assert.deepEqual(after.registrations,[]);
  assert.equal(after.approval,null);
  assert.deepEqual(fixture.tools.slice(0,2),liveLikeTools);
 }finally{profile=originalProfile;stopSyncFixture();}
});

test('parallel confirmations preserve the winner and audit exactly one insert per ID',async()=>{
 const fixture=startSyncFixture();
 try{
  const {approval,registrations}=await (await call(syncPath,{member:true})).json();
  let reached=0;
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  fixture.beforeSave=async id=>{
   if(id!==registrations[0].id)return;
   if(++reached===2)release();
   await gate;
  };
  const runs=await Promise.all([confirmSync(approval),confirmSync(approval)]);
  assert.deepEqual(runs.map(r=>r.status),[200,200]);
  assert.equal(reached,2);
  const results=(await Promise.all(runs.map(r=>r.json()))).flatMap(r=>r.results);
  assert.equal(results.filter(row=>row.status==='present').length,registrations.length);
  assert.equal(new Set(fixture.audited).size,registrations.length);
  assert.equal(fixture.audited.length,registrations.length);
  assert.deepEqual(fixture.tools.slice(0,2),liveLikeTools);
 }finally{stopSyncFixture();}
});

test('missing categories block the owner plan and partial failure leaves a retryable remainder',async()=>{
 const fixture=startSyncFixture();
 try{
  const preview=async()=> (await call(syncPath,{member:true})).json();
  const removed=fixture.categories.splice(1,1)[0];
  const blocked=await preview();
  assert.equal(blocked.approval,null);
  assert.ok(blocked.blockers.includes('image-to-png:CATEGORY_MISSING'));
  fixture.categories.push(removed);
  const initial=await preview();
  fixture.failId=initial.registrations[1].id;
  const partial=await confirmSync(initial.approval);
  const {results}=await partial.json();
  assert.deepEqual(results.map((row:{status:string})=>row.status),
   ['inserted','failed',...initial.registrations.slice(2).map(()=> 'not_attempted')]);
  assert.deepEqual(fixture.audited,[initial.registrations[0].id]);
  fixture.failId=undefined;
  const retry=await preview();
  assert.deepEqual(retry.registrations,initial.registrations.slice(1));
  assert.equal((await confirmSync(retry.approval)).status,200);
  assert.equal(fixture.tools.length,implementedTools.length);
  assert.equal(fixture.audited.length,implementedTools.length-2);
 }finally{stopSyncFixture();}
});

test('only authenticated admin receives real Auth email and UUID fields, with global search',async()=>{
 const guest=await call('/api/admin/users?q=member%40example.invalid');
 assert.equal(guest.status,401);
 adminActive=true;
 try{
  const list=await call('/api/admin/users',{member:true});
  assert.equal(list.status,200);
  const data=await list.json();
  assert.deepEqual(data.users.map((user:{id:string;email:string})=>[user.id,user.email]),[
   [id,'owner@example.invalid'],[otherId,'member@example.invalid']
  ]);
  assert.equal(data.users[1].role,'member');
  const emailSearch=await call('/api/admin/users?q=MEMBER%40example.invalid',{member:true});
  assert.equal(emailSearch.status,200);
  assert.deepEqual((await emailSearch.json()).users.map((user:{id:string})=>user.id),[otherId]);
  const uuidSearch=await call('/api/admin/users?q='+otherId.slice(0,8),{member:true});
  assert.deepEqual((await uuidSearch.json()).users.map((user:{id:string})=>user.id),[otherId]);
  const empty=await call('/api/admin/users?q=does-not-exist',{member:true});
  assert.deepEqual((await empty.json()).users,[]);
 }finally{adminActive=false;}
});
test('existing user management accepts membership updates but rejects new admin grants',async()=>{
 adminActive=true;
 const submit=(authority:string|null)=>fetch('http://127.0.0.1:'+port+'/api/admin/users',{
  method:'POST',headers:{cookie:'__Host-lunar=session-member','content-type':'application/json',origin:'http://127.0.0.1:'+port},
  body:JSON.stringify({id:otherId,suspended:false,vvip_until:null,authority})
 });
 try{
  const promotion=await submit('admin');
  assert.equal(promotion.status,403);
  assert.equal((await promotion.json()).error,'ADMIN_AUTHORITY_LOCKED');
  const update=await submit(null);
  assert.equal(update.status,200);
 }finally{adminActive=false;}
});

for(const {id,name} of [
 {id:'motion-2d',name:'Motion 2D'},
 {id:'crypto-market',name:'Crypto Market Scanner'},
 {id:'prompt-studio',name:'Prompt Studio'},
 {id:'ai-image',name:'Lunar AI Image'},
 {id:'anime-discover',name:'Anime Discover'},
 {id:'ocr-intel',name:'OCR Intel'},
 {id:'ai-video',name:'Lunar AI Video'},
 {id:'document-ai',name:'Document AI'},
]){
 test(id+' catalog entry follows registration and owner activation',async()=>{
  const originalCategory=category;
  const autoTrace={...tool,id:'auto-trace',name:'Auto Trace',category_id:'tools',access_policy:'vvip',active:true,maintenance:false};
  const pending={...autoTrace,id,name,access_policy:'member',active:false};
  const path='/api/tools/'+id;
  const visible=async(member:boolean)=>{
   const response=await call('/api/catalog',{member});
   assert.equal(response.status,200);
   return (await response.json()).tools.map(({id,allowed}:{id:string;allowed:boolean})=>({id,allowed}));
  };
  try{
   category={id:'tools',name:'Tools',active:true};
   catalogRows=[];
   assert.deepEqual(await visible(false),[]);
   assert.equal((await call(path,{member:true})).status,404);

   catalogRows=[autoTrace];
   assert.deepEqual(await visible(false),[{id:'auto-trace',allowed:false}]);
   assert.equal((await call(path,{member:true})).status,404);

   catalogRows=[autoTrace,pending];
   assert.deepEqual(await visible(true),[{id:'auto-trace',allowed:false}]);
   assert.equal((await call(path,{member:true})).status,403);

   catalogRows=[autoTrace,{...pending,active:true}];
   for(const member of [false,true]){
    const expected=[{id:'auto-trace',allowed:false},{id,allowed:member}];
    const byId=(a:typeof expected[number],b:typeof expected[number])=>a.id.localeCompare(b.id);
    assert.deepEqual((await visible(member)).sort(byId),expected.sort(byId));
   }
   assert.equal((await call(path)).status,403);
   const member=await call(path,{member:true});
   assert.equal(member.status,200);
   assert.equal((await member.json()).tool.id,id);
  }finally{
   catalogRows=undefined;
   category=originalCategory;
  }
 });
}

test('Placeholder Prompt uses the public provider by default and is protected by tool access', async () => {
 const original=tool;
 const path='/api/tools/placeholder-studio';
 try {
  tool={...tool,id:'placeholder-studio',name:'Placeholder Studio',access_policy:'member',active:true,maintenance:false};
  const guest=await call(path);
  assert.equal(guest.status,403);
  assert.equal(Object.hasOwn(await guest.json(),'promptAvailable'),false);
  const member=await call(path,{member:true});
  assert.equal(member.status,200);
  assert.equal((await member.json()).promptAvailable,true);
  assert.equal((await call(path+'/execute',{member:true,post:true})).status,404);
  tool={...tool,maintenance:true};
  assert.equal((await call(path,{member:true})).status,503);
 } finally {
  tool=original;
 }
});
