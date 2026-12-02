import {isImplementedTool} from './tools/manifest.ts';
import {canUse} from './policy.ts';

type Category = {id:string;active:boolean};
type Tool = {id:string;category_id:string;active:boolean;maintenance:boolean;access_policy:string};

// Visibility is independent of identity; authorization is annotation only.
export function publicCatalog<C extends Category,T extends Tool>(role:string,categories:readonly C[],tools:readonly T[]){
 const activeCategories=categories.filter(c=>c.active);
 const byId=new Map(activeCategories.map(c=>[c.id,c]));
 const visible=tools.filter(t=>t.active&&isImplementedTool(t.id)&&byId.has(t.category_id));
 return {role,categories:activeCategories,tools:visible.map(t=>({...t,allowed:canUse(role,t,byId.get(t.category_id))}))};
}
