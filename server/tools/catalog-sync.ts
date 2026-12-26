import {SupabaseError} from '../supabase-transport.ts';
import {implementedTools,type ToolDefinition} from './manifest.ts';
import {toolRegistry} from './registry.ts';
import {validateRegistry} from './registry-validator.ts';
export type NewTool={id:string;name:string;category_id:string;active:false;access_policy:'member';maintenance:false;maintenance_message:'';sort_order:0;version:1};
export interface CatalogReader {read():Promise<{categories:string[];tools:{id:string;category_id:string}[]}>}
export interface CatalogStore extends CatalogReader {insert(row:NewTool):Promise<'inserted'|'existing'>}
export async function syncCatalogWithRegistry(store:CatalogStore,frontend:Readonly<Record<string,unknown>>,apply=false){
 return syncValidatedCatalog(store,implementedTools,validateRegistry(implementedTools,Object.keys(frontend),toolRegistry),apply);
}
// Internal execution core; production entry always validates the actual registry.
export function syncValidatedCatalog(store:CatalogStore,definitions:readonly ToolDefinition[],errors:readonly string[],apply=false){
 return syncCatalogCore(store,definitions,errors,apply===true?store.insert.bind(store):undefined);
}
export function planValidatedCatalog(store:CatalogReader,definitions:readonly ToolDefinition[],errors:readonly string[]){
 return syncCatalogCore(store,definitions,errors);
}

async function syncCatalogCore(store:CatalogReader,definitions:readonly ToolDefinition[],errors:readonly string[],insert?:CatalogStore['insert']){
 const snapshot=await checkedSnapshot(store);const ids=new Set<string>(definitions.map(t=>t.id));const existing=snapshot.tools.filter(t=>ids.has(t.id)).map(t=>t.id);
 const orphaned=snapshot.tools.filter(t=>!ids.has(t.id)).map(t=>t.id);
 const pending=definitions.filter(t=>!existing.includes(t.id));
 const blockers=[...errors,...orphaned.map(id=>id+':CATALOG_ORPHAN'),...pending.filter(t=>!snapshot.categories.includes(t.registration.categoryId)).map(t=>t.id+':CATEGORY_MISSING'),...snapshot.tools.filter(t=>!snapshot.categories.includes(t.category_id)).map(t=>t.id+':CATEGORY_MISSING')];
 const registrations:NewTool[]=pending.map(t=>({id:t.id,name:t.name,category_id:t.registration.categoryId,active:t.registration.defaultActive,access_policy:t.registration.defaultAccess,maintenance:false,maintenance_message:'',sort_order:0,version:1}));
 const inserted:string[]=[];const concurrent:string[]=[];const failed:string[]=[];const uncertain:string[]=[];
 if(insert&&!blockers.length)for(const row of registrations){try{
 const current=await checkedSnapshot(store);if(current.tools.some(tool=>tool.id===row.id)){concurrent.push(row.id);continue;}
 if(!current.categories.includes(row.category_id))throw Error('CATEGORY_MISSING');
 const result=await insert(row);
 (result==='inserted'?inserted:concurrent).push(row.id);
 }catch(e){const unknown=e instanceof SupabaseError&&e.code==='INSERT_UNCERTAIN';(unknown?uncertain:failed).push(row.id);blockers.push(row.id+(unknown?':INSERT_UNCERTAIN':':INSERT_FAILED'));break;}}
 return {mode:insert?'apply':'dry-run',existing,orphaned,registrations,pending:pending.map(t=>t.id),inserted,concurrent,failed,uncertain,notAttempted:pending.map(t=>t.id).filter(id=>![...inserted,...concurrent,...failed,...uncertain].includes(id)),blockers};
}

async function checkedSnapshot(store:CatalogReader){
 const snapshot=await store.read();
 const validId=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
 if(!snapshot||!Array.isArray(snapshot.categories)||!Array.isArray(snapshot.tools)||!snapshot.categories.every(validId)||new Set(snapshot.categories).size!==snapshot.categories.length||!snapshot.tools.every(t=>t&&validId(t.id)&&validId(t.category_id))||new Set(snapshot.tools.map(t=>t.id)).size!==snapshot.tools.length)throw new SupabaseError(502,'INVALID_CATALOG_RESPONSE','INVALID_CATALOG_RESPONSE');
 return snapshot;
}
