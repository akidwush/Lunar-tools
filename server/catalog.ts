export type CategoryChange={
 id:string;name:string;active:boolean;sort_order:number;version:number;
};
export type ToolChange=CategoryChange&{
 category_id:string;access_policy:'guest'|'member'|'vvip';
 maintenance:boolean;maintenance_message:string;
};
const id=(v:unknown)=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
function record(v:unknown):v is Record<string,unknown>{
 return v!==null&&typeof v==='object'&&!Array.isArray(v);
}
export function validCategory(value:unknown):value is CategoryChange{
 if(!record(value))return false;
 const b=value;
 return id(b.id)&&b.id!=='all'&&typeof b.name==='string'&&!!b.name.trim()&&b.name.length<=80&&
  typeof b.active==='boolean'&&typeof b.sort_order==='number'&&Number.isInteger(b.sort_order)&&
  Math.abs(b.sort_order)<=100000&&typeof b.version==='number'&&Number.isInteger(b.version)&&b.version>=0;
}
export function validTool(value:unknown):value is ToolChange{
 if(!record(value))return false;
 const b=value;
 return validCategory({...b,id:b.id==='all'?'tool-all':b.id})&&id(b.category_id)&&b.category_id!=='all'&&
  typeof b.access_policy==='string'&&['guest','member','vvip'].includes(b.access_policy)&&
  typeof b.maintenance==='boolean'&&typeof b.maintenance_message==='string'&&b.maintenance_message.length<=300;
}
