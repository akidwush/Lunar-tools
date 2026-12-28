import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSupabaseTransport,SupabaseError,SUPABASE_TIMEOUT_MS} from './supabase-transport.ts';
const settings={url:'https://example.invalid/',pub:'fixture-public',secret:'fixture-secret',enabled:true};
test('auth and database headers remain isolated',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[];
 const mock:typeof fetch=async(input,init)=>{calls.push({url:String(input),init});return Response.json([])};
 const t=createSupabaseTransport(settings,mock);
 await t.upstream('/auth/v1/user',{token:'fixture-user'});
 await t.db('tools');
 assert.equal(calls[0].url,'https://example.invalid/auth/v1/user');
 assert.equal(new Headers(calls[0].init?.headers).get('apikey'),settings.pub);
 assert.equal(new Headers(calls[0].init?.headers).get('authorization'),'Bearer fixture-user');
 assert.equal(new Headers(calls[1].init?.headers).get('apikey'),settings.secret);
 assert.equal(new Headers(calls[1].init?.headers).get('prefer'),'return=representation');
 assert.ok(calls[1].init?.signal);
 assert.equal(SUPABASE_TIMEOUT_MS,10000);
});
test('postgres conflict codes distinct with compatible status and redacted message',async()=>{
 for(const code of ['23505','40001','23503']){
 const t=createSupabaseTransport(settings,async()=>Response.json({code,message:settings.secret},{status:409}));
 await assert.rejects(t.db('tools'),(e:unknown)=>e instanceof SupabaseError&&e.code===code&&e.status===(code==='23503'?502:409)&&e.message==='UPSTREAM_REJECTED'&&!JSON.stringify(e).includes(settings.secret));
 }
});
test('network and timeout errors sanitized',async()=>{
 for(const name of ['TimeoutError','TypeError']){
 const t=createSupabaseTransport(settings,async()=>{throw Object.assign(new Error(settings.secret),{name})});
 await assert.rejects(t.db('tools'),(e:unknown)=>e instanceof SupabaseError&&e.status===503&&e.code===(name==='TimeoutError'?'TIMEOUT':'TRANSPORT_FAILURE')&&e.message==='SERVICE_UNAVAILABLE');
 }
});
test('modern secret key does not become bearer token',async()=>{
 const t=createSupabaseTransport({...settings,secret:'sb_secret_fixture'},async(_,init)=>{assert.equal(new Headers(init?.headers).get('authorization'),null);return new Response(null,{status:204})});
 assert.equal(await t.db('tools'),null);
});

test('unsafe base URLs and cross-origin paths never reach fetch',async()=>{
 let calls=0;const request:typeof fetch=async()=>{calls++;return Response.json([])};
 for(const url of ['http://example.invalid','https://user:pass@example.invalid','https://example.invalid/path']){
  await assert.rejects(createSupabaseTransport({...settings,url},request).db('tools'),{code:'INVALID_UPSTREAM_URL'});
 }
 await assert.rejects(createSupabaseTransport(settings,request).upstream('//other.invalid/path'),{code:'INVALID_UPSTREAM_URL'});
 assert.equal(calls,0);
});
test('transport refuses redirects',async()=>{
 const t=createSupabaseTransport(settings,async(_,init)=>{assert.equal(init?.redirect,'error');throw new TypeError('redirect rejected')});
 await assert.rejects(t.db('tools'),{code:'TRANSPORT_FAILURE'});
});

test('platform version conflicts preserve HTTP 409 without leaking upstream details',async()=>{
 const t=createSupabaseTransport(settings,async()=>Response.json({code:'PT409',message:settings.secret},{status:409}));
 await assert.rejects(t.db('rpc/platform_save_settings'),
  {status:409,code:'PT409',message:'PLATFORM_VERSION_CONFLICT'});
});
