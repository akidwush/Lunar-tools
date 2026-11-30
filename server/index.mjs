import {createServer} from 'node:http';
import {effectiveRole,canUse} from './policy.mjs';
const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:pub,SUPABASE_SECRET_KEY:secret,APP_ORIGIN:origin}=process.env;
const configured=Boolean(url&&pub&&secret&&origin);
const err=(status,message)=>Object.assign(new Error(message),{status});
async function upstream(path,{method='GET',body,token,db=false}={}){
 if(!configured)throw err(503,'SUPABASE_NOT_CONFIGURED');
 const key=db?secret:pub;
 const response=await fetch(url.replace(/\/$/,'')+path,{method,headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:db&&!key.startsWith('sb_secret_')?{Authorization:'Bearer '+key}:{}),...(db?{Prefer:'return=representation'}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!response.ok){const detail=await response.json().catch(()=>({}));throw err(detail.code==='40001'||detail.code==='23505'?409:response.status===401?401:response.status===403?403:502,'UPSTREAM_REJECTED');}
 return response.status===204?null:response.json();
}
const db=(path,opts={})=>upstream('/rest/v1/'+path,{...opts,db:true});
const eq=v=>encodeURIComponent(v);
const one=async path=>(await db(path))[0]||null;
function token(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-lunar='))?.slice(13)||null;}
async function identity(req){
 const t=token(req);if(!t)return {role:'guest',admin:false,user:null};
 const user=await upstream('/auth/v1/user',{token:t});
 if(!user?.id||user.is_anonymous)throw err(401,'INVALID_SESSION');
 const [profile,admin]=await Promise.all([one('profiles?id=eq.'+eq(user.id)),one('admin_users?user_id=eq.'+eq(user.id))]);
 const role=effectiveRole(user,profile);
 return {role,admin:role!=='suspended'&&admin?.active===true,user:{id:user.id,email:user.email}};
}
function requireAdmin(ctx){if(!ctx.admin)throw err(ctx.user?403:401,'ADMIN_REQUIRED');}
async function json(req){let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>32768)throw err(413,'BODY_TOO_LARGE');}try{const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))throw 0;return b;}catch{throw err(400,'INVALID_JSON');}}
const idOk=v=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
const attempts=new Map();
function rate(req){const key=req.socket.remoteAddress||'unknown';const now=Date.now();for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k);const a=attempts.get(key)||{count:0,until:now+60000};if(++a.count>20)throw err(429,'RATE_LIMITED');attempts.set(key,a);}
const cookie=(value,age)=>'__Host-lunar='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
createServer(async(req,res)=>{
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
 try{
 const path=new URL(req.url,'http://localhost').pathname;const method=req.method;
 if(path==='/api/health'&&method==='GET')return send(configured?200:503,{configured});
 if(!['GET','HEAD'].includes(method)&&(!origin||req.headers.origin!==origin))throw err(403,'ORIGIN_REJECTED');
 if(path==='/api/auth/login'&&method==='POST'){
 rate(req);const b=await json(req);
 if(typeof b.email!=='string'||b.email.length>254||typeof b.password!=='string'||b.password.length>200||!b.password)throw err(400,'INVALID_CREDENTIALS');
 const session=await upstream('/auth/v1/token?grant_type=password',{method:'POST',body:{email:b.email,password:b.password}});
 if(!session.access_token||session.user?.is_anonymous)throw err(401,'INVALID_SESSION');
 res.setHeader('Set-Cookie',cookie(session.access_token,Math.min(3600,Number(session.expires_in)||3600)));return send(200,{ok:true});
 }
 if(path==='/api/auth/logout'&&method==='POST'){const t=token(req);res.setHeader('Set-Cookie',cookie('',0));if(t)await upstream('/auth/v1/logout?scope=local',{method:'POST',token:t}).catch(()=>{});return send(200,{ok:true});}
 const ctx=await identity(req);
 if(path==='/api/session'&&method==='GET')return send(200,ctx);
 if(path==='/api/catalog'&&method==='GET'){
 const [categories,tools]=await Promise.all([db('categories?active=eq.true&order=sort_order.asc,id.asc'),db('tools?active=eq.true&order=sort_order.asc,id.asc')]);
 return send(200,{categories,tools:tools.filter(t=>categories.some(c=>c.id===t.category_id)).map(t=>({...t,allowed:canUse(ctx.role,t,categories.find(c=>c.id===t.category_id))}))});
 }
 if(path.startsWith('/api/tools/')&&method==='GET'){const id=path.slice(11);if(!idOk(id))throw err(400,'INVALID_ID');const tool=await one('tools?id=eq.'+eq(id));if(!tool)throw err(404,'TOOL_NOT_FOUND');const category=await one('categories?id=eq.'+eq(tool.category_id));if(!canUse(ctx.role,tool,category))throw err(403,'TOOL_ACCESS_DENIED');return send(200,{allowed:true,tool});}
 if(path.startsWith('/api/admin/')){
 requireAdmin(ctx);
 if(path==='/api/admin/catalog'&&method==='GET'){const [categories,tools]=await Promise.all([db('categories?order=sort_order.asc,id.asc'),db('tools?order=sort_order.asc,id.asc')]);return send(200,{categories,tools});}
 if(path==='/api/admin/tools'&&method==='POST'){
 const b=await json(req);
 if(!idOk(b.id)||!idOk(b.category_id)||typeof b.name!=='string'||!b.name.trim()||b.name.length>80||!['guest','member','vvip'].includes(b.access_policy)||typeof b.active!=='boolean'||!Number.isInteger(b.sort_order)||Math.abs(b.sort_order)>100000||!Number.isInteger(b.version)||b.version<0)throw err(400,'INVALID_TOOL');
 const result=await db('rpc/save_tool',{method:'POST',body:{p_actor:ctx.user.id,p_id:b.id,p_name:b.name.trim(),p_category:b.category_id,p_policy:b.access_policy,p_active:b.active,p_order:b.sort_order,p_version:b.version}});return send(200,result);
 }
 if(path==='/api/admin/audit'&&method==='GET')return send(200,await db('audit_log?order=id.desc&limit=100'));
 }
 throw err(404,'NOT_FOUND');
 }catch(e){return send(e.status||503,{error:e.status?e.message:'SERVICE_UNAVAILABLE'});}
}).listen(3000,'0.0.0.0');
