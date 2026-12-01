import {implementedTools} from './manifest.ts';
import {toolRegistry} from './registry.ts';
import {validateRegistry} from './registry-validator.ts';
export type NewTool={id:string;name:string;category_id:string;active:false;access_policy:'member';maintenance:false;maintenance_message:'';sort_order:0;version:1};
export interface CatalogStore {read():Promise<{categories:string[];tools:{id:string;category_id:string}[]}>;insert(row:NewTool):Promise<'inserted'|'existing'>}
export async function syncCatalogWithRegistry(store:CatalogStore,frontend:Readonly<Record<string,unknown>>,apply=false){
 const definitions=implementedTools;
 const errors=validateRegistry(definitions,Object.keys(frontend),toolRegistry);
 const snapshot=await store.read();const ids=new Set<string>(definitions.map(t=>t.id));const existing=snapshot.tools.filter(t=>ids.has(t.id)).map(t=>t.id);
 const orphaned=snapshot.tools.filter(t=>!ids.has(t.id)).map(t=>t.id);
 const pending=definitions.filter(t=>!existing.includes(t.id));
 const blockers=[...errors,...orphaned.map(id=>id+':CATALOG_ORPHAN'),...pending.filter(t=>!snapshot.categories.includes(t.registration.categoryId)).map(t=>t.id+':CATEGORY_MISSING'),...snapshot.tools.filter(t=>!snapshot.categories.includes(t.category_id)).map(t=>t.id+':CATEGORY_MISSING')];
 const inserted:string[]=[];const concurrent:string[]=[];
 if(apply&&!blockers.length)for(const t of pending){try{
 const current=await store.read();if(current.tools.some(row=>row.id===t.id)){concurrent.push(t.id);continue;}
 if(!current.categories.includes(t.registration.categoryId))throw Error('CATEGORY_MISSING');
 const result=await store.insert({id:t.id,name:t.name,category_id:t.registration.categoryId,active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1});
 (result==='inserted'?inserted:concurrent).push(t.id);
 }catch{blockers.push(t.id+':INSERT_FAILED_OR_UNCERTAIN');break;}}
 return {mode:apply?'apply':'dry-run',existing,orphaned,pending:pending.map(t=>t.id),inserted,concurrent,blockers};
}
