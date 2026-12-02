import {implementedTools} from './tools/manifest.ts';
export function previewOwnerEnabled(env:NodeJS.ProcessEnv,ctx:{admin:boolean;authority?:string|null;user:unknown;role:string}){
 return env.VERCEL==='1'&&env.VERCEL_ENV==='preview'&&ctx.admin&&ctx.authority==='super_admin'&&Boolean(ctx.user)&&ctx.role!=='suspended';
}
export function previewEnabled(env:NodeJS.ProcessEnv){return env.VERCEL==='1'&&env.VERCEL_ENV==='preview';}
export function previewEntries(existing:readonly {id:string}[],categories:readonly {id:string;active:boolean}[]){
 const ids=new Set(existing.map(t=>t.id));
 return implementedTools.filter(t=>!ids.has(t.id)&&categories.some(c=>c.id===t.registration.categoryId&&c.active)).map(t=>({id:t.id,name:t.name,category_id:t.registration.categoryId,active:true,access_policy:t.registration.defaultAccess,maintenance:false,maintenance_message:'',sort_order:0,version:1,preview_only:true}));
}
