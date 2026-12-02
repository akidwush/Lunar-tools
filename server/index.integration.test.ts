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
   const filter=url.searchParams.get('id');
   return json(res,200,!filter||filter==='eq.'+tool.id?[tool]:[]);
  }
  if(url.pathname==='/rest/v1/rpc/save_tool')return json(res,200,{ok:true});
  if(url.pathname==='/rest/v1/rpc/manage_user')return json(res,200,{ok:true});
  if(url.pathname==='/rest/v1/categories')return json(res,200,[category]);
  return json(res,404,{error:'unknown'});
 });
 upstreamPort=await listen(upstream);
 port=await freePort();
 child=await startApi(port);
});
async function startApi(apiPort:number,preview=false){
 if(!tlsDir)throw Error('TLS fixture unavailable');
 const origin='http://127.0.0.1:'+apiPort;
 const server=spawn(process.execPath,[process.env.LUNAR_TEST_ENTRY||'server/index.ts'],{cwd:process.cwd(),env:{...process.env,PORT:String(apiPort),NODE_EXTRA_CA_CERTS:join(tlsDir,'cert.pem'),SUPABASE_URL:'https://127.0.0.1:'+upstreamPort,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SECRET_KEY:'sb_secret_test',APP_ORIGIN:origin,AUTO_TRACE_COLOR_PROVIDER_ENABLED:'false',HD4_VECTOR_INK_AUTHORIZED:'false',HD4_FALLBACK_AUTHORIZED:'false',HD4_TEMP_UPLOAD_AUTHORIZED:'false',TRUST_PROXY:'false',VERCEL:preview?'1':'',VERCEL_ENV:preview?'preview':''},stdio:['ignore','pipe','pipe']});
 let errors='';
 server.stderr?.on('data',(data:Buffer)=>{errors+=String(data)});
 for(let i=0;i<70;i++){
  if(server.exitCode!==null)break;
  try{const response=await fetch(origin+'/api/health');if(response.status===200)return server;}catch{}
  await new Promise(resolve=>setTimeout(resolve,75));
 }
 await stopApi(server);
 throw Error('API failed to start: '+errors.slice(0,500));
}
async function stopApi(server:ChildProcess){
 if(server.exitCode!==null||server.signalCode!==null)return;
 await new Promise<void>(resolve=>{
  server.once('exit',()=>resolve());
  server.kill('SIGTERM');
 });
}
after(async()=>{
 if(child)await stopApi(child);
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
  assert.deepEqual((await response.json()).implementations,[{id:'auto-trace',name:'Auto Trace'},{id:'image-upscale',name:'Perbesar Gambar 4x'},{id:'image-hd-enhancer-v4',name:'Lunar Image HD Enhancer V4'}]);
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

test('HD4 catalog visibility and server execution authorization remain separate',async()=>{
 const beforeTool=tool,beforeCategory=category,beforeProfile=profile;
 const path='/api/tools/image-hd-enhancer-v4/execute';
 try{
  tool={id:'image-hd-enhancer-v4',name:'Lunar Image HD Enhancer V4',category_id:'tools',access_policy:'member',active:true,maintenance:false};
  category={id:'tools',name:'Tools',active:true};
  const catalog=await call('/api/catalog');
  assert.equal(catalog.status,200);
  const publicResult=await catalog.json();
  assert.equal(publicResult.tools[0].id,tool.id);
  assert.equal(publicResult.tools[0].allowed,false);
  assert.equal((await call(path,{post:true})).status,403);
  const member=await call(path,{member:true,post:true});
  assert.equal(member.status,400);
  assert.equal((await member.json()).error,'HD4_UPLOAD_INVALID');
  profile={...profile,vvip_until:'2099-01-01'};
  assert.equal((await call(path,{member:true,post:true})).status,400);
  profile={...profile,suspended:true};
  assert.equal((await call(path,{member:true,post:true})).status,403);
  profile={...profile,suspended:false};
  tool={...tool,maintenance:true};
  const maintenance=await call(path,{member:true,post:true});
  assert.equal(maintenance.status,503);
  assert.equal((await maintenance.json()).error,'TOOL_MAINTENANCE');
  tool={...tool,maintenance:false,active:false};
  assert.deepEqual((await (await call('/api/catalog')).json()).tools,[]);
 }finally{tool=beforeTool;category=beforeCategory;profile=beforeProfile;}
});


test('preview cards explain owner access without enabling unregistered tool execution',async()=>{
 const previewPort=await freePort();
 const preview=await startApi(previewPort,true);
 const savedCategory=category;
 const savedAdmin=adminActive;
 const previewOrigin='http://127.0.0.1:'+previewPort;
 const path='/api/tools/image-hd-enhancer-v4';
 const memberHeaders={cookie:'__Host-lunar=session-member'};
 try{
  category={id:'tools',name:'Tools',active:true};
  adminActive=false;
  const catalog=await (await fetch(previewOrigin+'/api/catalog')).json();
  assert.ok(catalog.tools.some((row:{id:string;allowed:boolean})=>row.id==='image-hd-enhancer-v4'&&!row.allowed));
  for(const headers of [{},memberHeaders]){
   const response=await fetch(previewOrigin+path,{headers});
   assert.equal(response.status,403);
   assert.deepEqual(await response.json(),{error:'TOOL_PREVIEW_OWNER_REQUIRED'});
  }
  assert.equal((await call(path)).status,404);
  adminActive=true;
  const owner=await fetch(previewOrigin+path,{headers:memberHeaders});
  assert.equal(owner.status,200);
  assert.equal((await owner.json()).tool.preview_only,true);
  assert.equal((await fetch(previewOrigin+path+'/config',{headers:memberHeaders})).status,404);
  const execute=await fetch(previewOrigin+path+'/execute',{method:'POST',headers:{...memberHeaders,origin:previewOrigin,'content-type':'application/json'},body:'{}'});
  assert.equal(execute.status,404);
  category={...category,active:false};
  assert.equal((await fetch(previewOrigin+path)).status,404);
 }finally{
  category=savedCategory;
  adminActive=savedAdmin;
  await stopApi(preview);
 }
});
