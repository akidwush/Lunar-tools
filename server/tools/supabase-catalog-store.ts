import {createSupabaseTransport,SupabaseError} from '../supabase-transport.ts';
import type {CatalogStore,NewTool} from './catalog-sync.ts';
type Transport=ReturnType<typeof createSupabaseTransport>;
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
const invalid=()=>new SupabaseError(502,'INVALID_CATALOG_RESPONSE','INVALID_CATALOG_RESPONSE');
function category(value:unknown){
 if(!value||typeof value!=='object'||!('id' in value)||!idOk(value.id)||!('active' in value)||typeof value.active!=='boolean')throw invalid();
 return {id:value.id,active:value.active};
}
function tool(value:unknown):{id:string;category_id:string}{
 if(!value||typeof value!=='object'||!('id' in value)||!idOk(value.id)||!('category_id' in value)||!idOk(value.category_id))throw invalid();
 return {id:value.id,category_id:value.category_id};
}
async function pages<T>(db:Transport['db'],table:string,select:string,parse:(v:unknown)=>T,key:(v:T)=>string):Promise<T[]>{
 const rows:T[]=[];const seen=new Set<string>();let cursor='';
 for(let page=0;page<1000;page++){
  const data=await db<unknown>(table+'?select='+select+'&order=id.asc&limit=100'+(cursor?'&id=gt.'+encodeURIComponent(cursor):''));
  if(!Array.isArray(data)||data.length>100)throw invalid();
  if(!data.length)return rows;
  for(const raw of data){const row=parse(raw);const id=key(row);if(seen.has(id)||id===cursor)throw invalid();seen.add(id);rows.push(row);cursor=id;}
 }
 throw new SupabaseError(502,'CATALOG_PAGE_LIMIT','CATALOG_PAGE_LIMIT');
}
export async function readCatalogSnapshot(db:Transport['db']){
 const [categoryStates,tools]=await Promise.all([
  pages(db,'categories','id,active',category,v=>v.id),
  pages(db,'tools','id,category_id',tool,v=>v.id),
 ]);
 return {categories:categoryStates.map(row=>row.id),tools,categoryStates};
}
function adapter(transport:Transport,authorize:((row:NewTool)=>boolean)|undefined,sleep:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms)),random= Math.random,clock=()=>performance.now()):CatalogStore{
 return {
  async read(){
   const {categories,tools}=await readCatalogSnapshot(transport.db);
   return {categories,tools};
  },
  async insert(row:NewTool){
   if(!authorize)throw new SupabaseError(403,'PRODUCTION_WRITE_BLOCKED','PRODUCTION_WRITE_BLOCKED');
   if(!idOk(row.id)||!idOk(row.category_id)||typeof row.name!=='string'||!row.name.trim()||row.name.length>80||row.active!==false||row.access_policy!=='member'||row.maintenance!==false||row.maintenance_message!==''||row.sort_order!==0||row.version!==1)throw invalid();
   const end=clock()+35000;
   const remaining=()=>Math.max(0,Math.floor(end-clock()));
   const deadline=AbortSignal.timeout(35000);
   const requestSignal=()=>{
    if(deadline.aborted||remaining()<=0)throw uncertain();
    return AbortSignal.any([deadline,AbortSignal.timeout(remaining())]);
   };
   const uncertain=()=>new SupabaseError(503,'INSERT_UNCERTAIN','INSERT_UNCERTAIN');
   async function reconcile(){
    try{
     const result=await transport.db<unknown>('tools?select=id,category_id&id=eq.'+encodeURIComponent(row.id),{signal:requestSignal()});
     if(remaining()<=0||deadline.aborted)throw uncertain();
     if(!Array.isArray(result)||result.length>1||(result.length===1&&tool(result[0]).id!==row.id))throw invalid();
     return result.length===1;
    }catch{throw uncertain();}
   }
   for(let attempt=1;attempt<=3;attempt++){
    if(deadline.aborted||remaining()<=0)throw uncertain();
    if(!authorize(row))throw new SupabaseError(403,'REGISTRATION_NOT_APPROVED');
    try{
     const result=await transport.db<unknown>('tools',{method:'POST',body:{id:row.id,name:row.name,category_id:row.category_id,active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1},signal:requestSignal()});
     if(remaining()<=0||deadline.aborted)throw uncertain();
     if(!Array.isArray(result)||result.length!==1||tool(result[0]).id!==row.id||tool(result[0]).category_id!==row.category_id)throw invalid();
     return 'inserted';
    }catch(e){
     if(!(e instanceof SupabaseError)||e.code==='INSERT_UNCERTAIN'||remaining()<=0||deadline.aborted)throw uncertain();
     if(e.code==='23505'){if(await reconcile())return 'existing';throw e;}
     if(e.code==='23503'||e.status===401||e.status===403||e.status===400)throw e;
     const ambiguous=e.status>=500;
     if(!ambiguous&&e.code!=='40001'&&e.status!==429)throw e;
     if(ambiguous&&await reconcile())return 'existing';
     if(attempt===3){if(ambiguous)throw uncertain();throw e;}
     const delay=Math.max(e.retryAfterMs,100*2**(attempt-1)+Math.floor(random()*100));
     if(delay>2000||delay>=remaining()){if(ambiguous)throw uncertain();throw e;}
     await sleep(delay);
    }
   }
   throw uncertain();
  }
 };
}
function releaseTransport(env:NodeJS.ProcessEnv){
 return createSupabaseTransport({url:env.SUPABASE_URL,pub:env.SUPABASE_PUBLISHABLE_KEY,secret:env.SUPABASE_SECRET_KEY,enabled:true});
}
export function createSupabaseCatalogStore(env=process.env):CatalogStore{return adapter(releaseTransport(env),undefined);}
export function createApprovedCatalogStore(env:NodeJS.ProcessEnv,rows:readonly NewTool[],expiresAt:number):CatalogStore{
 const approved=new Map(rows.map(row=>[row.id,JSON.stringify(row)]));
 return adapter(releaseTransport(env),row=>Date.now()<expiresAt&&approved.get(row.id)===JSON.stringify(row));
}
// Test-only injection uses an unreachable fixture URL and never reads environment credentials.
export function createMockCatalogStore(request:typeof fetch,sleep?:(ms:number)=>Promise<void>,random?:()=>number,clock?:()=>number):CatalogStore{
 return adapter(createSupabaseTransport({url:'https://catalog-fixture.invalid',pub:'fixture-public',secret:'fixture-secret',enabled:true},request),()=>true,sleep,random,clock);
}
