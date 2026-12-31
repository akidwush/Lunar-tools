import type {ToolDefinition} from './manifest.ts';
export function validateRegistry(definitions:readonly ToolDefinition[],frontend:readonly string[],server:Readonly<Record<string,unknown>>):string[]{
 const errors:string[]=[];const ids=new Set<string>();
 for(const t of definitions){
 const fail=(code:string)=>errors.push(t.id+':'+code);
 if(ids.has(t.id))fail('DUPLICATE_ID');ids.add(t.id);
 if(!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(t.id)||t.id.length>64)fail('INVALID_ID');
 if(!t.name.trim()||t.name.length>80)fail('INVALID_NAME');
 if(!['offline','online','hybrid','browser-online'].includes(t.mode))fail('INVALID_MODE');
 if(!Number.isSafeInteger(t.contractVersion)||t.contractVersion<1)fail('INVALID_VERSION');
 if(!frontend.includes(t.id))fail('FRONTEND_IMPLEMENTATION_MISSING');
 const hasAdapter=Object.hasOwn(server,t.id);
 if((t.mode==='online'||t.mode==='hybrid')&&!hasAdapter)fail('SERVER_IMPLEMENTATION_MISSING');
 if(t.mode==='browser-online'&&hasAdapter)fail('BROWSER_TOOL_SERVER_ADAPTER');
 if(!/^[a-z][a-z0-9_-]{0,63}$/.test(t.registration.categoryId)||t.registration.categoryId==='all'||t.registration.defaultAccess!=='member'||t.registration.defaultActive!==false)fail('INVALID_REGISTRATION');
 const adapter=server[t.id];
 if(Object.hasOwn(server,t.id)){
 if(!adapter||typeof adapter!=='object'||!('execute' in adapter)||typeof adapter.execute!=='function'||!('config' in adapter)||typeof adapter.config!=='function'||!('rateScope' in adapter)||typeof adapter.rateScope!=='string'||!adapter.rateScope.trim())fail('INVALID_EXECUTION_ADAPTER');
 if(!adapter||typeof adapter!=='object'||!('maxBodyBytes' in adapter)||typeof adapter.maxBodyBytes!=='number'||!Number.isSafeInteger(adapter.maxBodyBytes)||adapter.maxBodyBytes<1)fail('INVALID_PAYLOAD_LIMIT');
 }
 }
 for(const id of [...frontend,...Object.keys(server)])if(!ids.has(id))errors.push(id+':REGISTRY_ORPHAN');
 return errors;
}
