type User={id:string;email?:string;is_anonymous?:boolean};
type Profile={id:string;suspended?:boolean;vvip_until?:string|null};
type Admin={user_id:string;active?:boolean;authority?:string};
type Category={id:string;active:boolean};
type Tool={id:string;category_id:string;active:boolean;maintenance:boolean;access_policy:string};
type Session={access_token:string;refresh_token:string;expires_in?:number;user?:User};
type Context={role:string;admin:boolean;authority?:string|null;user:User|null;profile?:{suspended:boolean;vvip_until:string|null}};
import {environmentTransport} from './supabase-transport.ts';
import {confirmOwnerCatalog,previewOwnerCatalog} from './tools/owner-catalog-sync.ts';
type Body=Record<string,unknown>;
const publicErrors=new Set(["SESSION_REFRESH_REQUIRED","INVALID_SESSION","BODY_TOO_LARGE","INVALID_JSON","AUTH_USERS_INVALID","ORIGIN_REJECTED","INVALID_CREDENTIALS","INVALID_REGISTRATION","SIGNUP_SESSION_UNAVAILABLE","NO_SESSION","TOOL_NOT_FOUND","INVALID_ID","TOOL_MAINTENANCE","TOOL_ACCESS_DENIED","INVALID_SEARCH","INVALID_PAGE","AUTH_SEARCH_LIMIT","PROFILE_MISSING","INVALID_USER_CHANGE","ADMIN_AUTHORITY_LOCKED","INVALID_CATEGORY","INVALID_TOOL","TOOL_NOT_IMPLEMENTED","NOT_FOUND","ADMIN_REQUIRED","TOOL_MAINTENANCE","TOOL_ACCESS_DENIED","UPSTREAM_REJECTED","SUPABASE_NOT_CONFIGURED","SERVICE_UNAVAILABLE","RATE_LIMITED","ACCOUNT_SUSPENDED","OWNER_REQUIRED","CATALOG_PLAN_STALE","INVALID_CATALOG_CONFIRMATION","INVALID_PLATFORM_INPUT","PLATFORM_VERSION_CONFLICT","SITE_MAINTENANCE"]);
export function publicErrorMessage(e:unknown):string{return e instanceof Error&&publicErrors.has(e.message)?e.message:'SERVICE_UNAVAILABLE';}
const statusOf=(e:unknown)=>e instanceof Error&&'status' in e&&typeof e.status==='number'?e.status:undefined;
import {clientAddress,createRateLimiter} from './rate-limit.ts';
import {checkWebsiteMaintenance,platformRequest} from './platform.ts';
import {implementedTools,isImplementedTool} from './tools/manifest.ts';
import {toolRegistry} from './tools/registry.ts';
import {asuClient} from './tools/remove-bg/asu-provider.ts';
import {previewEnabled,previewOwnerEnabled,previewEntries} from './preview-catalog.ts';
import {validCategory,validTool} from './catalog.ts';
import {publicCatalog} from './public-catalog.ts';
import {validEmail,validPassword,readCookie,sessionCookies,clearCookies,validateChange} from './auth-core.ts';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import type {RasterResult} from './tools/image-result.ts';
import {effectiveRole,canUse} from './policy.ts';
const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:pub,SUPABASE_SECRET_KEY:secret}=process.env;
const origin=process.env.APP_ORIGIN?.replace(/\/$/,'')||
 (process.env.VERCEL_URL?'https://'+process.env.VERCEL_URL:undefined);
const configured=Boolean(url&&pub&&secret&&origin);
const catalogSyncEnabled=process.env.VERCEL!=='1'||process.env.VERCEL_ENV==='production';
const allowedOrigins=new Set([
 origin,
 ...(process.env.VERCEL==='1'
 ? [process.env.VERCEL_URL,process.env.VERCEL_BRANCH_URL,process.env.VERCEL_PROJECT_PRODUCTION_URL]
   .filter((host):host is string=>typeof host==='string'&&/^[a-z0-9.-]+\.vercel\.app$/i.test(host))
   .map(host=>'https://'+host)
 : [])
].filter((value):value is string=>typeof value==='string'));
const err=(status:number,message:string)=>Object.assign(new Error(message),{status});
const {upstream,db}=environmentTransport(configured);
const eq=(v:string)=>encodeURIComponent(v);
const one=async <T>(path:string):Promise<T|null>=>(await db<T[]>(path))[0]||null;
function token(req:IncomingMessage){return readCookie(req,'__Host-lunar');}
async function identity(req:IncomingMessage):Promise<Context>{
 const t=token(req);if(!t){if(readCookie(req,'__Host-lunar-refresh'))throw err(401,'SESSION_REFRESH_REQUIRED');return {role:'guest',admin:false,user:null};}
 const user=await upstream<User>('/auth/v1/user',{token:t});
 if(!user?.id||user.is_anonymous)throw err(401,'INVALID_SESSION');
 const [profile,admin]=await Promise.all([one<Profile>('profiles?id=eq.'+eq(user.id)),one<Admin>('admin_users?user_id=eq.'+eq(user.id))]);
 const role=effectiveRole(user,profile,Date.now(),admin);
 return {role,admin:role!=='suspended'&&admin?.active===true&&['admin','super_admin'].includes(admin.authority||''),authority:role!=='suspended'&&admin?.active?admin.authority:null,user:{id:user.id,email:user.email},profile:{suspended:profile?.suspended===true,vvip_until:profile?.vvip_until??null}};
}
function requireAdmin(ctx:Context):asserts ctx is Context&{admin:true;user:User}{if(!ctx.admin||!ctx.user)throw err(ctx.user?403:401,'ADMIN_REQUIRED');}
async function ownsCatalog(ctx:Context){
 if(!ctx.admin||ctx.authority!=='super_admin'||!ctx.user)return false;
 const owners=await db<{user_id:string}[]>('admin_users?select=user_id&active=eq.true&authority=eq.super_admin&limit=2');
 return Array.isArray(owners)&&owners.length===1&&owners[0]?.user_id===ctx.user.id;
}
async function json(req:IncomingMessage,limit=32768):Promise<Body>{let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>limit)throw err(413,'BODY_TOO_LARGE');}try{const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))throw 0;return b;}catch{throw err(400,'INVALID_JSON');}}
const idOk=(v:unknown)=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
async function authUserPage(page:number,perPage:number):Promise<User[]>{
 const payload=await upstream<unknown>('/auth/v1/admin/users?page='+page+'&per_page='+perPage,{db:true});
 if(!payload||typeof payload!=='object'||!('users' in payload)||!Array.isArray(payload.users))throw err(502,'AUTH_USERS_INVALID');
 const users:User[]=[];
 for(const item of payload.users){
  if(!item||typeof item!=='object'||!('id' in item)||typeof item.id!=='string'||!('email' in item)||item.email!==null&&typeof item.email!=='string')throw err(502,'AUTH_USERS_INVALID');
  users.push({id:item.id,email:typeof item.email==='string'?item.email:undefined});
 }
 return users;
}
const limiter=createRateLimiter({trustProxy:process.env.TRUST_PROXY==='true'});
const rate=(req:IncomingMessage,scope='auth')=>limiter.check(req,scope);
const cookie=(value:string,age:number)=>'__Host-lunar='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
const MAX_RASTER_BYTES_IN_DELIVERY=64*1024*1024;
let rasterBytesInDelivery=0;
async function streamRaster(res:ServerResponse,{bytes,mime,width,height}:RasterResult,signal:AbortSignal){
 function* chunks(){
  for(let offset=0;offset<bytes.byteLength;offset+=65536)yield bytes.subarray(offset,offset+65536);
 }
 signal.throwIfAborted();
 if(rasterBytesInDelivery+bytes.byteLength>MAX_RASTER_BYTES_IN_DELIVERY)throw err(503,'SERVICE_UNAVAILABLE');
 rasterBytesInDelivery+=bytes.byteLength;
 try{
  res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
   'X-Lunar-Image-Width':String(width),'X-Lunar-Image-Height':String(height),'Vary':'Accept'});
  await pipeline(Readable.from(chunks()),res,{signal:AbortSignal.any([signal,AbortSignal.timeout(30_000)])});
 }finally{rasterBytesInDelivery-=bytes.byteLength}
}

export async function handleRequest(req:IncomingMessage,res:ServerResponse){
 const send=(status:number,data:unknown)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
 try{
 const requestUrl=new URL(req.url||'/','http://localhost');
 const path=requestUrl.pathname;const method=req.method||'';
 const platform={path,method,params:requestUrl.searchParams,body:()=>json(req,40000),address:clientAddress(req,{trustProxy:process.env.TRUST_PROXY==='true'}),secret};
 if(path==='/api/health'&&method==='GET')return send(configured?200:503,{configured});
 if(!['GET','HEAD'].includes(method)&&(!req.headers.origin||!allowedOrigins.has(req.headers.origin)))throw err(403,'ORIGIN_REJECTED');
 if((path==='/api/website'&&method==='GET')||(path==='/api/feedback'&&method==='POST')){
  if(path==='/api/feedback')rate(req,'feedback');
  return send(200,await platformRequest(db,platform));
 }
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
 const session=await upstream<Session>('/auth/v1/signup',{method:'POST',body:{email:b.email,password:b.password}});
 if(!session.access_token||!session.refresh_token)throw err(409,'SIGNUP_SESSION_UNAVAILABLE');
 res.setHeader('Set-Cookie',sessionCookies(session));return send(200,{ok:true});
 }
 if(path==='/api/auth/refresh'&&method==='POST'){
 rate(req);const refresh=readCookie(req,'__Host-lunar-refresh');if(!refresh)throw err(401,'NO_SESSION');
 const session=await upstream<Session>('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:refresh}});
 res.setHeader('Set-Cookie',sessionCookies(session));return send(200,{ok:true});
 }
 // Public catalog remains visible even when a session is expired or invalid.
 const ctx=path==='/api/catalog'&&method==='GET'?await identity(req).catch(()=>({role:'guest',admin:false,user:null})):await identity(req);
 if(path==='/api/session'&&method==='GET')return send(200,ctx);
 if(path==='/api/catalog'&&method==='GET'){
 const [categories,tools]=await Promise.all([db<Category[]>('categories?active=eq.true&order=sort_order.asc,id.asc'),db<Tool[]>('tools?active=eq.true&order=sort_order.asc,id.asc')]);
 const preview=previewEnabled(process.env)?previewEntries(await db<Tool[]>('tools?select=id'),categories):[];
 return send(200,publicCatalog(ctx.role,categories,[...tools,...preview]));
 }
 const operation=path.match(/^\/api\/tools\/([a-z][a-z0-9_-]{0,63})\/(config|execute)$/);
 if(operation&&((operation[2]==='config'&&method==='GET')||(operation[2]==='execute'&&method==='POST'))){
  const id=operation[1];if(!isImplementedTool(id))throw err(404,'TOOL_NOT_FOUND');
  const implementation=toolRegistry[id];
  if(!implementation)throw err(404,'TOOL_NOT_FOUND');
  if(operation[2]==='execute')rate(req,implementation.rateScope);
  const tool=await one<Tool>('tools?id=eq.'+eq(id));
  const category=tool?await one<Category>('categories?id=eq.'+eq(tool.category_id)):null;
  if(!tool)throw err(404,'TOOL_NOT_FOUND');
  if(!canUse(ctx.role,tool,category))throw err(tool.active&&category?.active&&tool.maintenance?503:403,tool.maintenance?'TOOL_MAINTENANCE':'TOOL_ACCESS_DENIED');
  if(await checkWebsiteMaintenance(db))throw err(503,'SITE_MAINTENANCE');
  if(operation[2]==='config')return send(200,implementation.config());
  const body=await json(req,implementation.maxBodyBytes);
  const controller=new AbortController();
  const disconnect=()=>controller.abort();
  const closed=()=>{if(!res.writableEnded)disconnect()};
  req.once('aborted',disconnect);res.once('close',closed);
  if(req.aborted||res.destroyed)disconnect();
  try{
  const streamImage=req.headers.accept?.split(',').some(type=>type.trim()==='image/*')===true;
  const removeBgClient=id==='remove-bg'?asuClient(platform.address,req.headers['user-agent'],req.headers['x-vercel-forwarded-for']):undefined;
 const result=await implementation.execute(body,{signal:controller.signal,ownerId:ctx.user?.id,streamImage,removeBgClient});
  if('image' in result){
   await streamRaster(res,result.image,controller.signal);
   return;
  }
  return send(result.status,result.body);
 }
  finally{req.removeListener('aborted',disconnect);res.removeListener('close',closed);}
 }
 if(path.startsWith('/api/tools/')&&method==='GET'){
  const id=path.slice(11);
  if(!idOk(id))throw err(400,'INVALID_ID');
  if(!isImplementedTool(id))throw err(404,'TOOL_NOT_FOUND');
  const tool=await one<Tool>('tools?id=eq.'+eq(id));
  const capability=id==='placeholder-studio'
   ? {promptAvailable:(process.env.PLACEHOLDER_PROMPT_PROVIDER_AUTHORIZED??'true').trim()==='true'}
   : {};
  if(!tool&&previewOwnerEnabled(process.env,ctx)){
   const categories=await db<Category[]>('categories?active=eq.true');
   const entry=previewEntries(await db<Tool[]>('tools?select=id'),categories).find(t=>t.id===id);
   if(entry){
    if(await checkWebsiteMaintenance(db))throw err(503,'SITE_MAINTENANCE');
    return send(200,{allowed:true,tool:entry,...capability});
   }
  }
  if(!tool)throw err(404,'TOOL_NOT_FOUND');
  const category=await one<Category>('categories?id=eq.'+eq(tool.category_id));
  if(tool.active&&category?.active&&tool.maintenance)throw err(503,'TOOL_MAINTENANCE');
  if(!canUse(ctx.role,tool,category))throw err(403,'TOOL_ACCESS_DENIED');
  if(await checkWebsiteMaintenance(db))throw err(503,'SITE_MAINTENANCE');
  return send(200,{allowed:true,tool,...capability});
 }
 if(path.startsWith('/api/admin/')){
 requireAdmin(ctx);
 if(/^\/api\/admin\/(overview|website|announcements|feedback|audit)$/.test(path)){
  if(!await ownsCatalog(ctx))throw err(403,'OWNER_REQUIRED');
  const result=await platformRequest(db,{...platform,actor:ctx.user.id});
  if(result!==undefined)return send(200,result);
 }
 if(path==='/api/admin/catalog-sync'&&(method==='GET'||method==='POST')){
  if(!catalogSyncEnabled||!url||!secret||!await ownsCatalog(ctx))throw err(403,'OWNER_REQUIRED');
  if(method==='GET')return send(200,await previewOwnerCatalog(db,secret,url,ctx.user.id));
  return send(200,await confirmOwnerCatalog(db,secret,url,ctx.user.id,await json(req,1024)));
 }
 if(path==='/api/admin/users'&&method==='GET'){
 const params=new URL(req.url||'/','http://localhost').searchParams;
 const page=Number(params.get('page')||1);
 const query=(params.get('q')||'').trim().toLowerCase();
 if(!Number.isInteger(page)||page<1||page>10000||query.length>120)throw err(400,'INVALID_SEARCH');
 const limit=50;
 let authUsers:User[]=[];
 let hasMore=false;
 if(query){
  if(page>100)throw err(400,'INVALID_PAGE');
  const matches:User[]=[];
  const needed=page*limit+1;
  let complete=false;
  for(let authPage=1;authPage<=100;authPage++){
   const batch=await authUserPage(authPage,1000);
   for(const user of batch)if(user.id.toLowerCase().includes(query)||user.email?.toLowerCase().includes(query))matches.push(user);
   if(batch.length<1000){complete=true;break;}
   if(matches.length>=needed){complete=true;break;}
  }
  if(!complete)throw err(503,'AUTH_SEARCH_LIMIT');
  authUsers=matches.slice((page-1)*limit,page*limit);
  hasMore=matches.length>page*limit;
 }else{
  authUsers=await authUserPage(page,limit);
  hasMore=authUsers.length===limit;
 }
 if(!authUsers.length)return send(200,{users:[],page,has_more:false});
 const ids=authUsers.map(user=>user.id);
 const [profiles,admins]=await Promise.all([
  db<Profile[]>('profiles?id=in.('+ids.join(',')+')'),
  db<Admin[]>('admin_users?active=eq.true&user_id=in.('+ids.join(',')+')')
 ]);
 const profileById=new Map(profiles.map(profile=>[profile.id,profile]));
 const adminById=new Map(admins.map(admin=>[admin.user_id,admin]));
 const users=authUsers.map(user=>{
  const profile=profileById.get(user.id);
  if(!profile)throw err(503,'PROFILE_MISSING');
  const admin=adminById.get(user.id);
  return {...profile,id:user.id,email:user.email||null,authority:admin?.authority||null,role:effectiveRole(user,profile,Date.now(),admin)};
 });
 return send(200,{users,page,has_more:hasMore});
 }
 if(path==='/api/admin/users'&&method==='POST'){
 const b=await json(req);if(!validateChange(b))throw err(400,'INVALID_USER_CHANGE');
 if(b.authority!==null)throw err(403,'ADMIN_AUTHORITY_LOCKED');
 await db('rpc/manage_user',{method:'POST',body:{p_actor:ctx.user.id,p_target:b.id,p_suspended:b.suspended,p_vvip_until:b.vvip_until,p_authority:b.authority}});return send(200,{ok:true});
 }
 if(path==='/api/admin/catalog'&&method==='GET'){const [categories,tools,canSync]=await Promise.all([db<Category[]>('categories?order=sort_order.asc,id.asc'),db<Tool[]>('tools?order=sort_order.asc,id.asc'),catalogSyncEnabled&&ownsCatalog(ctx).catch(()=>false)]);return send(200,{categories,tools,canSync,implementations:implementedTools.map(({id,name})=>({id,name}))});}
 if(path==='/api/admin/categories'&&method==='POST'){
 const b=await json(req);if(!validCategory(b))throw err(400,'INVALID_CATEGORY');
 return send(200,await db('rpc/save_category',{method:'POST',body:{p_actor:ctx.user.id,p_id:b.id,p_name:b.name.trim(),p_active:b.active,p_order:b.sort_order,p_version:b.version}}));
 }
 if(path==='/api/admin/tools'&&method==='POST'){
 const b=await json(req);
 if(!validTool(b))throw err(400,'INVALID_TOOL');
 if(b.active&&!isImplementedTool(b.id))throw err(400,'TOOL_NOT_IMPLEMENTED');
 if(b.version<1)throw err(400,'INVALID_TOOL');
 const result=await db('rpc/save_tool',{method:'POST',body:{p_actor:ctx.user.id,p_id:b.id,p_name:b.name.trim(),p_category:b.category_id,p_policy:b.access_policy,p_active:b.active,p_order:b.sort_order,p_version:b.version,p_maintenance:b.maintenance,p_message:b.maintenance_message.trim()}});return send(200,result);
 }
 }
 throw err(404,'NOT_FOUND');
 }catch(e){
 if(res.destroyed)return;
 if(res.headersSent){res.destroy();return;}
 return send(statusOf(e)||503,{error:statusOf(e)?publicErrorMessage(e):'SERVICE_UNAVAILABLE'});
 }
}
