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
let adminActive=false;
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
 upstream=createTlsServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>{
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
  if(url.pathname==='/rest/v1/profiles')return json(res,200,url.searchParams.get('id')?.startsWith('in.')?[profile,otherProfile]:[profile]);
  if(url.pathname==='/rest/v1/admin_users')return json(res,200,adminActive?[{user_id:id,active:true,authority:'super_admin'}]:[]);
  if(url.pathname==='/rest/v1/tools'){
   const selectedId=url.searchParams.get('id');
   const activeOnly=url.searchParams.get('active')==='eq.true';
   const rows=catalogRows??[tool];
   return json(res,200,rows.filter(row=>(!selectedId||selectedId==='eq.'+row.id)&&(!activeOnly||row.active)));
  }
  if(url.pathname==='/rest/v1/rpc/save_tool')return json(res,200,{ok:true});
  if(url.pathname==='/rest/v1/rpc/manage_user')return json(res,200,{ok:true});
  if(url.pathname==='/rest/v1/categories')return json(res,200,[category]);
  return json(res,404,{error:'unknown'});
 });
 upstreamPort=await listen(upstream);
 port=await freePort();
 const origin='http://127.0.0.1:'+port;
 child=spawn(process.execPath,[process.env.LUNAR_TEST_ENTRY||'server/index.ts'],{cwd:process.cwd(),env:{...process.env,PORT:String(port),NODE_EXTRA_CA_CERTS:cert,SUPABASE_URL:'https://127.0.0.1:'+upstreamPort,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SECRET_KEY:'sb_secret_test',APP_ORIGIN:origin,AUTO_TRACE_COLOR_PROVIDER_ENABLED:'false',TRUST_PROXY:'false'},stdio:['ignore','pipe','pipe']});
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
  const save=(id:string)=>fetch('http://127.0.0.1:'+port+'/api/admin/tools',{method:'POST',headers:{cookie:'__Host-lunar=session-member','content-type':'application/json',origin:'http://127.0.0.1:'+port},body:JSON.stringify({id,name:'Tool',category_id:'converter',access_policy:'guest',active:true,maintenance:false,maintenance_message:'',sort_order:10,version:0})});
  const denied=await save('missing-engine');
  assert.equal(denied.status,400);
  assert.equal((await denied.json()).error,'TOOL_NOT_IMPLEMENTED');
  assert.equal((await save('auto-trace')).status,200);
 }finally{tool=original;adminActive=false;}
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

test('Motion 2D catalog entry follows registration and owner activation',async()=>{
 const originalCategory=category;
 const autoTrace={...tool,id:'auto-trace',name:'Auto Trace',category_id:'tools',access_policy:'vvip',active:true,maintenance:false};
 const motion={...autoTrace,id:'motion-2d',name:'Motion 2D',access_policy:'member',active:false};
 const path='/api/tools/motion-2d';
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

  catalogRows=[autoTrace,motion];
  assert.deepEqual(await visible(true),[{id:'auto-trace',allowed:false}]);
  assert.equal((await call(path,{member:true})).status,403);

  catalogRows=[autoTrace,{...motion,active:true}];
  assert.deepEqual(await visible(false),[{id:'auto-trace',allowed:false},{id:'motion-2d',allowed:false}]);
  assert.deepEqual(await visible(true),[{id:'auto-trace',allowed:false},{id:'motion-2d',allowed:true}]);
  assert.equal((await call(path)).status,403);
  const member=await call(path,{member:true});
  assert.equal(member.status,200);
  assert.equal((await member.json()).tool.id,'motion-2d');
 }finally{
  catalogRows=undefined;
  category=originalCategory;
 }
});
