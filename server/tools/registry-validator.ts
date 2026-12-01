import type {ToolDefinition} from './manifest.ts';
export function validateRegistry(definitions:readonly ToolDefinition[],frontend:readonly string[],server:readonly string[]):string[]{
 const errors:string[]=[];const ids=new Set<string>();
 for(const t of definitions){
 const fail=(code:string)=>errors.push(t.id+':'+code);
 if(ids.has(t.id))fail('DUPLICATE_ID');ids.add(t.id);
 if(!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(t.id)||t.id.length>64)fail('INVALID_ID');
 if(!t.name.trim()||t.name.length>80)fail('INVALID_NAME');
 if(!['offline','online','hybrid'].includes(t.mode))fail('INVALID_MODE');
 if(!Number.isSafeInteger(t.contractVersion)||t.contractVersion<1)fail('INVALID_VERSION');
 if(!frontend.includes(t.id))fail('FRONTEND_IMPLEMENTATION_MISSING');
 if(t.mode!=='offline'&&!server.includes(t.id))fail('SERVER_IMPLEMENTATION_MISSING');
 if(!/^[a-z][a-z0-9_-]{0,63}$/.test(t.registration.categoryId)||t.registration.categoryId==='all'||t.registration.defaultAccess!=='member'||t.registration.defaultActive!==false)fail('INVALID_REGISTRATION');
 }
 for(const id of [...frontend,...server])if(!ids.has(id))errors.push(id+':REGISTRY_ORPHAN');
 return errors;
}
