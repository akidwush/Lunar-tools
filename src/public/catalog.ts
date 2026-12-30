import {api} from '../auth/client';
export type Role='guest'|'member'|'vvip'|'suspended';
export type Category={id:string;name:string;sort_order:number};
export type Tool={id:string;name:string;category_id:string;access_policy:'guest'|'member'|'vvip';allowed:boolean;maintenance:boolean;maintenance_message:string;sort_order:number};
export type Catalog={role:Role;categories:Category[];tools:Tool[]};
export async function loadCatalog():Promise<Catalog>{return api('catalog');}
export async function checkTool(id:string,signal?:AbortSignal){return api('tools/'+encodeURIComponent(id),undefined,signal);}
