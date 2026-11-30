import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';

let api,upstream,child,port,upstreamPort;
const id='11111111-2222-4333-8444-555555555555';
let tool={id:'auto-trace',name:'Auto Trace',category_id:'converter',access_policy:'member',active:true,maintenance:false};
let category={id:'converter',name:'Converter',active:true};
let profile={id,suspended:false,vvip_until:null};
async function listen(server,port=0){
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});
 return server.address().port;
}
async function freePort(){const temporary=createServer();const n=await listen(temporary);await new Promise(resolve=>temporary.close(resolve));return n}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
before(async()=>{
 upstream=createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/auth/v1/user'){
   if(req.headers.authorization!=='Bearer session-member')return json(res,401,{error:'invalid_session'});
   return json(res,200,{id,email:'test@example.invalid',is_anonymous:false});
  }
  if(url.pathname==='/rest/v1/profiles')return json(res,200,[profile]);
  if(url.pathname==='/rest/v1/admin_users')return json(res,200,[]);
  if(url.pathname==='/rest/v1/tools')return json(res,200,[tool]);
  if(url.pathname==='/rest/v1/categories')return json(res,200,[category]);
  return json(res,404,{error:'unknown'});
 });
 upstreamPort=await listen(upstream);
 port=await freePort();
 const origin='http://127.0.0.1:'+port;
 child=spawn(process.execPath,['server/index.mjs'],{cwd:process.cwd(),env:{...process.env,PORT:String(port),SUPABASE_URL:'http://127.0.0.1:'+upstreamPort,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',SUPABASE_SECRET_KEY:'sb_secret_test',APP_ORIGIN:origin,AUTO_TRACE_COLOR_PROVIDER_ENABLED:'false',TRUST_PROXY:'false'},stdio:['ignore','pipe','pipe']});
 let errors='';child.stderr.on('data',d=>errors+=String(d));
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
  await Promise.race([new Promise(resolve=>child.once('exit',resolve)),new Promise(resolve=>setTimeout(resolve,1500))]);
 }
 if(upstream)await new Promise(resolve=>upstream.close(resolve));
});
const call=(path,{member=false,post=false}={})=>fetch('http://127.0.0.1:'+port+path,{method:post?'POST':'GET',headers:{...(member?{cookie:'__Host-lunar=session-member'}:{}),...(post?{'content-type':'application/json',origin:'http://127.0.0.1:'+port}:{})},body:post?JSON.stringify({action:'color-trace',image:'invalid'}):undefined});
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
