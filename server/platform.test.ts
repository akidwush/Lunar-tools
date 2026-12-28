import {test} from 'node:test';
import assert from 'node:assert/strict';
import {platformRequest} from './platform.ts';
import type {environmentTransport} from './supabase-transport.ts';

const owner='11111111-2222-4333-8444-555555555555';
const base={params:new URLSearchParams(),address:'127.0.0.1',secret:'fixture-key',body:async()=>({})};
const settings={name:'',logo:'',banner:'',video:'',about:'',support:'',links:[],maintenance:false,maintenanceMessage:''};

test('website rejects non-HTTPS media and announcement requires a valid schedule',async()=>{
 const db:ReturnType<typeof environmentTransport>['db']=async()=>{throw Error('Unexpected database write')};
 await assert.rejects(platformRequest(db,{...base,actor:owner,path:'/api/admin/website',method:'POST',
  body:async()=>({config:{...settings,logo:'http://example.invalid/'},version:1})}),{message:'INVALID_PLATFORM_INPUT'});
 await assert.rejects(platformRequest(db,{...base,actor:owner,path:'/api/admin/announcements',method:'POST',
  body:async()=>({id:null,version:0,title:'Test',body:'Test',status:'active',starts_at:'2030-02-01T00:00:00Z',ends_at:'2030-01-01T00:00:00Z'})}),{message:'INVALID_PLATFORM_INPUT'});
});
test('audit selects and exposes only safe metadata',async()=>{
 const paths:string[]=[];
 const db:ReturnType<typeof environmentTransport>['db']=async <T>(path:string)=>{
  paths.push(path);
  return [{id:1,actor:owner,entity_id:'sb_secret_hidden',action:'website.save',created_at:'2026-01-01T00:00:00Z',before_data:{token:'secret data'}}] as T;
 };
 const result=await platformRequest(db,{...base,actor:owner,path:'/api/admin/audit',method:'GET',params:new URLSearchParams({action:'website.save',page:'2'})});
 assert.match(paths[0],/^audit_log\?select=id,actor,action,entity_id,created_at/);
 assert.match(paths[0],/&offset=20$/);
 assert.doesNotMatch(JSON.stringify(result),/sb_secret_hidden|secret data|before_data/);
 assert.match(JSON.stringify(result),/redacted/);
});
test('feedback persists a keyed bucket without storing the client address',async()=>{
 const writes:unknown[]=[];
 const db:ReturnType<typeof environmentTransport>['db']=async <T>(path:string,options?:{body?:unknown})=>{
  assert.equal(path,'rpc/platform_submit_feedback');
  writes.push(options?.body);
  return false as T;
 };
 await assert.rejects(platformRequest(db,{...base,path:'/api/feedback',method:'POST',
  body:async()=>({kind:'bug',message:'Laporan pengujian'})}),{message:'RATE_LIMITED'});
 assert.match(JSON.stringify(writes),/"p_key":"[0-9a-f]{64}"/);
 assert.doesNotMatch(JSON.stringify(writes),/127\.0\.0\.1|fixture-key/);
});

test('favicon is optional for older clients and validates HTTPS like other media',async()=>{
 const writes:unknown[]=[];
 const db:ReturnType<typeof environmentTransport>['db']=async <T>(path:string,options?:{body?:unknown})=>{
  assert.equal(path,'rpc/platform_save_settings');
  writes.push(options?.body);
  return 2 as T;
 };
 const save=(config:unknown)=>platformRequest(db,{...base,actor:owner,path:'/api/admin/website',method:'POST',body:async()=>({config,version:1})});
 await assert.rejects(save({...settings,favicon:'http://example.invalid/favicon.ico'}),{message:'INVALID_PLATFORM_INPUT'});
 await assert.rejects(save({...settings,favicon:'https://user:secret@example.invalid/favicon.ico'}),{message:'INVALID_PLATFORM_INPUT'});
 await save(settings);
 await save({...settings,favicon:'https://example.invalid/favicon.ico'});
 await save({...settings,favicon:''});
 assert.deepEqual(writes,[
  {p_actor:owner,p_config:settings,p_version:1},
  {p_actor:owner,p_config:{...settings,favicon:'https://example.invalid/favicon.ico'},p_version:1},
  {p_actor:owner,p_config:{...settings,favicon:''},p_version:1},
 ]);
});
