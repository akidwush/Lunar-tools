import {env} from 'node:process';
type Options={method?:string;body?:unknown;token?:string;db?:boolean;signal?:AbortSignal};
export const SUPABASE_TIMEOUT_MS=10000;
export class SupabaseError extends Error {
 readonly status:number;
 readonly code:string;
 readonly retryAfterMs:number;
 constructor(status:number,code:string,message='UPSTREAM_REJECTED',retryAfterMs=0){
  super(message);
  this.status=status;
  this.code=code;
  this.retryAfterMs=retryAfterMs;
 }
}
function retryAfter(value:string|null):number{
 if(!value)return 0;
 const ms=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-Date.now();
 return Number.isFinite(ms)?Math.max(0,ms):0;
}
export function createSupabaseTransport(settings:{url?:string;pub?:string;secret?:string;enabled:boolean},request:typeof fetch=fetch){
 const {url,pub,secret,enabled}=settings;
 async function upstream<T=unknown>(path:string,{method='GET',body,token,db=false,signal}:Options={}):Promise<T>{
 if(!enabled||!url||!pub||!secret)throw new SupabaseError(503,'NOT_CONFIGURED','SUPABASE_NOT_CONFIGURED');
 let target:URL;
 try{
  const base=new URL(url);
  if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||!path.startsWith('/')||path.startsWith('//'))throw Error();
  target=new URL(path,base);
  if(target.origin!==base.origin)throw Error();
 }catch{throw new SupabaseError(503,'INVALID_UPSTREAM_URL','SERVICE_UNAVAILABLE');}
 const key=db?secret:pub;
 try{
 const response=await request(target.href,{method,redirect:'error',headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:db&&!key.startsWith('sb_secret_')?{Authorization:'Bearer '+key}:{}),...(db?{Prefer:'return=representation'}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(SUPABASE_TIMEOUT_MS)]):AbortSignal.timeout(SUPABASE_TIMEOUT_MS)});
 if(!response.ok){const detail:unknown=await response.json().catch(()=>null);const raw=detail&&typeof detail==='object'&&'code' in detail?detail.code:undefined;const code=typeof raw==='string'&&['23505','40001','23503','PGRST205','PT409'].includes(raw)?raw:'HTTP_ERROR';throw new SupabaseError(code==='40001'||code==='23505'||code==='PT409'?409:[400,429,401,403].includes(response.status)?response.status:502,code,code==='PT409'?'PLATFORM_VERSION_CONFLICT':'UPSTREAM_REJECTED',retryAfter(response.headers.get('Retry-After')));}
 return (response.status===204?null:await response.json()) as T;
 }catch(e){if(e instanceof SupabaseError)throw e;throw new SupabaseError(503,e instanceof Error&&['TimeoutError','AbortError'].includes(e.name)?'TIMEOUT':'TRANSPORT_FAILURE','SERVICE_UNAVAILABLE');}
 }
 const db=<T=unknown>(path:string,opts:Options={})=>upstream<T>('/rest/v1/'+path,{...opts,db:true});
 return {upstream,db};
}
export function environmentTransport(enabled:boolean){return createSupabaseTransport({url:env.SUPABASE_URL,pub:env.SUPABASE_PUBLISHABLE_KEY,secret:env.SUPABASE_SECRET_KEY,enabled});}
