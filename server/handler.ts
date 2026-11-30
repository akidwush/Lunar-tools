type User={id:string;email?:string;is_anonymous?:boolean};
type Profile={id:string;suspended?:boolean;vvip_until?:string|null};
type Admin={user_id:string;active?:boolean;authority?:string};
type Category={id:string;active:boolean};
type Tool={id:string;category_id:string;active:boolean;maintenance:boolean;access_policy:string};
type Session={access_token:string;refresh_token:string;expires_in?:number;user?:User};
type Context={role:string;admin:boolean;authority?:string|null;user:User|null};
type Options={method?:string;body?:unknown;token?:string;db?:boolean};
type Body=Record<string,unknown>;
const statusOf=(e:unknown)=>e instanceof Error&&'status' in e&&typeof e.status==='number'?e.status:undefined;
import {createRateLimiter} from './rate-limit.ts';
import {implementedTools,isImplementedTool} from './tools/manifest.ts';
import {toolRegistry} from './tools/registry.ts';
import {validCategory,validTool} from './catalog.ts';
import {validEmail,validPassword,readCookie,sessionCookies,clearCookies,validateChange} from './auth-core.ts';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {effectiveRole,canUse} from './policy.ts';
const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:pub,SUPABASE_SECRET_KEY:secret}=process.env;
const origin=process.env.APP_ORIGIN?.replace(/\/$/,'')||
 (process.env.VERCEL_URL?'https://'+process.env.VERCEL_URL:undefined);
const configured=Boolean(url&&pub&&secret&&origin);
const allowedOrigins=new Set([
 origin,
 ...(process.env.VERCEL==='1'
 ? [process.env.VERCEL_URL,process.env.VERCEL_BRANCH_URL,process.env.VERCEL_PROJECT_PRODUCTION_URL]
   .filter((host):host is string=>typeof host==='string'&&/^[a-z0-9.-]+\.vercel\.app$/i.test(host))
   .map(host=>'https://'+host)
 : [])
].filter((value):value is string=>typeof value==='string'));
const err=(status:number,message:string)=>Object.assign(new Error(message),{status});
async function upstream<T=unknown>(path:string,{method='GET',body,token,db=false}:Options={}):Promise<T>{
 if(!configured||!url||!pub||!secret||!origin)throw err(503,'SUPABASE_NOT_CONFIGURED');
 const key=(db?secret:pub)!;
 const response=await fetch(url.replace(/\/$/,'')+path,{method,headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:db&&!key.startsWith('sb_secret_')?{Authorization:'Bearer '+key}:{}),...(db?{Prefer:'return=representation'}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!response.ok){const detail=await response.json().catch(()=>({}));throw err(detail.code==='40001'||detail.code==='23505'?409:response.status===400?400:response.status===429?429:response.status===401?401:response.status===403?403:502,'UPSTREAM_REJECTED');}
 return (response.status===204?null:await response.json()) as T;
}
const db=<T=unknown>(path:string,opts:Options={})=>upstream<T>('/rest/v1/'+path,{...opts,db:true});
const eq=(v:string)=>encodeURIComponent(v);
const one=async <T>(path:string):Promise<T|null>=>(await db<T[]>(path))[0]||null;
function token(req:IncomingMessage){return readCookie(req,'__Host-lunar');}
async function identity(req:IncomingMessage):Promise<Context>{
 const t=token(req);if(!t){if(readCookie(req,'__Host-lunar-refresh'))throw err(401,'SESSION_REFRESH_REQUIRED');return {role:'guest',admin:false,user:null};}
 const user=await upstream<User>('/auth/v1/user',{token:t});
 if(!user?.id||user.is_anonymous)throw err(401,'INVALID_SESSION');
 const [profile,admin]=await Promise.all([one<Profile>('profiles?id=eq.'+eq(user.id)),one<Admin>('admin_users?user_id=eq.'+eq(user.id))]);
 const role=effectiveRole(user,profile,Date.now(),admin);
 return {role,admin:role!=='suspended'&&admin?.active===true&&['admin','super_admin'].includes(admin.authority||''),authority:role!=='suspended'&&admin?.active?admin.authority:null,user:{id:user.id,email:user.email}};
}
function requireAdmin(ctx:Context):asserts ctx is Context&{admin:true;user:User}{if(!ctx.admin||!ctx.user)throw err(ctx.user?403:401,'ADMIN_REQUIRED');}
async function json(req:IncomingMessage,limit=32768):Promise<Body>{let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>limit)throw err(413,'BODY_TOO_LARGE');}try{const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))throw 0;return b;}catch{throw err(400,'INVALID_JSON');}}
const idOk=(v:unknown)=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
const limiter=createRateLimiter({trustProxy:process.env.TRUST_PROXY==='true'});
const rate=(req:IncomingMessage,scope='auth')=>limiter.check(req,scope);
const cookie=(value:string,age:number)=>'__Host-lunar='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
export async function handleRequest(req:IncomingMessage,res:ServerResponse){
 const send=(status:number,data:unknown)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
 try{
 const path=new URL(req.url||'/','http://localhost').pathname;const method=req.method||'';
 if(path==='/api/health'&&method==='GET')return send(configured?200:503,{configured});
 if(!['GET','HEAD'].includes(method)&&(!req.headers.origin||!allowedOrigins.has(req.headers.origin)))throw err(403,'ORIGIN_REJECTED');
 if(path==='/api/auth/login'&&method==='POST'){
 rate(req);const b=await json(req);
 if(typeof b.email!=='string'||b.email.length>254||typeof b.password!=='string'||b.password.length>200||!b.password)throw err(400,'INVALID_CREDENTIALS');
 const session=await upstream<Session>('/auth/v1/token?grant_type=password',{method:'POST',body:{email:b.email,password:b.password}});
 if(!session.access_token||session.user?.is_anonymous)throw err(401,'INVALID_SESSION');
 res.setHeader('Set-Cookie',sessionCookies(session));return send(200,{ok:true});
 }
 if(path==='/api/auth/logout'&&method==='POST'){const t=token(req);res.setHeader('Set-Cookie',clearCookies());if(t)await upstream('/auth/v1/logout?scope=local',{method:'POST',token:t}).catch(()=>{});return send(200,{ok:true});}
 if(path==='/api/auth/register'&&method==='POST'){
 rate(req);const b=await json(req);if(!validEmail(b.email)||!validPassword(b.password))throw err(400,'INVALID_REGISTRATION');
 await upstream('/auth/v1/signup',{method:'POST',body:{email:b.email,password:b.password}});return send(200,{ok:true});
 }
 if(path==='/api/auth/refresh'&&method==='POST'){
 rate(req);const refresh=readCookie(req,'__Host-lunar-refresh');if(!refresh)throw err(401,'NO_SESSION');
 const session=await upstream<Session>('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:refresh}});
 res.setHeader('Set-Cookie',sessionCookies(session));return send(200,{ok:true});
 }
 if(path==='/api/auth/recover'&&method==='POST'){
 rate(req);const b=await json(req);if(!validEmail(b.email))throw err(400,'INVALID_EMAIL');
 try{await upstream('/auth/v1/recover?redirect_to='+eq(origin+'/reset-password'),{method:'POST',body:{email:b.email}});}catch(e){if(statusOf(e)!==400)throw e;}return send(200,{ok:true});
 }
 if(path==='/api/auth/reset'&&method==='POST'){
 rate(req);const b=await json(req);if(!validPassword(b.password)||typeof b.access_token!=='string'||b.access_token.length>8192)throw err(400,'INVALID_RESET');
 await upstream('/auth/v1/user',{method:'PUT',token:b.access_token,body:{password:b.password}});
 await upstream('/auth/v1/logout?scope=global',{method:'POST',token:b.access_token});res.setHeader('Set-Cookie',clearCookies());return send(200,{ok:true});
 }
 const ctx=await identity(req);
 if(path==='/api/session'&&method==='GET')return send(200,ctx);
 if(path==='/api/catalog'&&method==='GET'){
 const [categories,tools]=await Promise.all([db<Category[]>('categories?active=eq.true&order=sort_order.asc,id.asc'),db<Tool[]>('tools?active=eq.true&order=sort_order.asc,id.asc')]);
 return send(200,{role:ctx.role,categories,tools:tools.filter(t=>isImplementedTool(t.id)&&categories.some(c=>c.id===t.category_id)).map(t=>({...t,allowed:canUse(ctx.role,t,categories.find(c=>c.id===t.category_id))}))});
 }
 const operation=path.match(/^\/api\/tools\/([a-z][a-z0-9_-]{0,63})\/(config|execute)$/);
 if(operation&&((operation[2]==='config'&&method==='GET')||(operation[2]==='execute'&&method==='POST'))){
  const id=operation[1];if(!isImplementedTool(id))throw err(404,'TOOL_NOT_FOUND');
  const implementation=toolRegistry[id];
  if(operation[2]==='execute')rate(req,implementation.rateScope);
  const tool=await one<Tool>('tools?id=eq.'+eq(id));
  const category=tool?await one<Category>('categories?id=eq.'+eq(tool.category_id)):null;
  if(!tool)throw err(404,'TOOL_NOT_FOUND');
  if(!canUse(ctx.role,tool,category))throw err(tool.active&&category?.active&&tool.maintenance?503:403,tool.maintenance?'TOOL_MAINTENANCE':'TOOL_ACCESS_DENIED');
  if(operation[2]==='config')return send(200,implementation.config());
  const body=await json(req,implementation.maxBodyBytes);
  const controller=new AbortController();
  const disconnect=()=>controller.abort();
  const closed=()=>{if(!res.writableEnded)disconnect()};
  req.once('aborted',disconnect);res.once('close',closed);
  if(req.aborted||res.destroyed)disconnect();
  try{const result=await implementation.execute(body,{signal:controller.signal});return send(result.status,result.body);}
  finally{req.removeListener('aborted',disconnect);res.removeListener('close',closed);}
 }
 if(path.startsWith('/api/tools/')&&method==='GET'){const id=path.slice(11);if(!idOk(id))throw err(400,'INVALID_ID');if(!isImplementedTool(id))throw err(404,'TOOL_NOT_FOUND');const tool=await one<Tool>('tools?id=eq.'+eq(id));if(!tool)throw err(404,'TOOL_NOT_FOUND');const category=await one<Category>('categories?id=eq.'+eq(tool.category_id));if(tool.active&&category?.active&&tool.maintenance)throw err(503,'TOOL_MAINTENANCE');if(!canUse(ctx.role,tool,category))throw err(403,'TOOL_ACCESS_DENIED');return send(200,{allowed:true,tool});}
 if(path.startsWith('/api/admin/')){
 requireAdmin(ctx);
 if(path==='/api/admin/users'&&method==='GET'){
 const page=Number(new URL(req.url||'/','http://localhost').searchParams.get('page')||1);if(!Number.isInteger(page)||page<1||page>10000)throw err(400,'INVALID_PAGE');
 const profiles=await db<Profile[]>('profiles?order=created_at.desc,id.asc&limit=50&offset='+((page-1)*50));
 const admins=await db<Admin[]>('admin_users?active=eq.true&user_id=in.('+profiles.map(p=>p.id).join(',')+')').catch(e=>{if(!profiles.length)return [];throw e;});
 return send(200,{users:profiles.map(p=>({...p,authority:admins.find(a=>a.user_id===p.id)?.authority||null,role:effectiveRole({id:p.id},p,Date.now(),admins.find(a=>a.user_id===p.id))})),page});
 }
 if(path==='/api/admin/users'&&method==='POST'){
 const b=await json(req);if(!validateChange(b))throw err(400,'INVALID_USER_CHANGE');
 await db('rpc/manage_user',{method:'POST',body:{p_actor:ctx.user.id,p_target:b.id,p_suspended:b.suspended,p_vvip_until:b.vvip_until,p_authority:b.authority}});return send(200,{ok:true});
 }
 if(path==='/api/admin/catalog'&&method==='GET'){const [categories,tools]=await Promise.all([db<Category[]>('categories?order=sort_order.asc,id.asc'),db<Tool[]>('tools?order=sort_order.asc,id.asc')]);return send(200,{categories,tools,implementations:implementedTools});}
 if(path==='/api/admin/categories'&&method==='POST'){
 const b=await json(req);if(!validCategory(b))throw err(400,'INVALID_CATEGORY');
 return send(200,await db('rpc/save_category',{method:'POST',body:{p_actor:ctx.user.id,p_id:b.id,p_name:b.name.trim(),p_active:b.active,p_order:b.sort_order,p_version:b.version}}));
 }
 if(path==='/api/admin/tools'&&method==='POST'){
 const b=await json(req);
 if(!validTool(b))throw err(400,'INVALID_TOOL');
 if(b.active&&!isImplementedTool(b.id))throw err(400,'TOOL_NOT_IMPLEMENTED');
 const result=await db('rpc/save_tool',{method:'POST',body:{p_actor:ctx.user.id,p_id:b.id,p_name:b.name.trim(),p_category:b.category_id,p_policy:b.access_policy,p_active:b.active,p_order:b.sort_order,p_version:b.version,p_maintenance:b.maintenance,p_message:b.maintenance_message.trim()}});return send(200,result);
 }
 if(path==='/api/admin/audit'&&method==='GET')return send(200,await db('audit_log?order=id.desc&limit=100'));
 }
 throw err(404,'NOT_FOUND');
 }catch(e){return send(statusOf(e)||503,{error:statusOf(e)&&e instanceof Error?e.message:'SERVICE_UNAVAILABLE'});}
}
