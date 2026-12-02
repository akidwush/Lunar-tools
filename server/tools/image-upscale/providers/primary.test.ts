import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrimaryAdapter,optionsOf,parseConfig,parseStatus,type ImageInput} from './primary.ts';
const id='a'.repeat(32);
const config={app_oss_conf:{endpoint:'https://oss-cn-shenzhen.aliyuncs.com',bucket:'bigjpg-upload',accesskeyid:'fixture-key',accesskeysecret:'fixture-secret'}};
const input:ImageInput={bytes:Uint8Array.of(1,2,3),mime:'image/png',width:1,height:1,fileName:'a.png',scale:4,style:'art',noise:1};
const signal=()=>new AbortController().signal;
test('original scale and defaults',()=>{
 assert.deepEqual(optionsOf({}),{scale:4,style:'art',noise:1,x2:2});
 for(const [scale,x2] of [[2,1],[4,2],[8,3],[16,4]])assert.equal(optionsOf({scale}).x2,x2);
 assert.throws(()=>optionsOf({scale:3}));
});
test('reject unsafe OSS configuration',()=>{
 assert.throws(()=>parseConfig({app_oss_conf:{...config.app_oss_conf,endpoint:'https://127.0.0.1'}}));
});
test('primary protocol preserves upload bytes and task payload',async()=>{
 const calls:string[]=[];
 const methods:string[]=[];
 const mock:typeof fetch=async(url,init)=>{
  const path=String(url);calls.push(path);methods.push(init?.method??'GET');
  assert.equal(init?.redirect,'error');
  if(init?.method==='DELETE'){
   assert.equal(path,calls[1]);
   assert.match(new Headers(init.headers).get('authorization')??'',/^OSS fixture-key:/);
   return new Response(null,{status:204});
  }
  if(path.endsWith('/conf'))return Response.json(config);
  if(init?.method==='PUT'){
   assert.deepEqual(init.body,Buffer.from(input.bytes));
   assert.equal(new Headers(init.headers).get('x-oss-object-acl'),'public-read');
   return new Response(null);
  }
  if(path.endsWith('/task')){
   assert.equal(typeof init?.body,'string');
   const body=typeof init?.body==='string'?init.body:'';
   const payload:unknown=JSON.parse(new URLSearchParams(body).get('conf')||'null');
   assert.deepEqual(payload,{x2:2,style:'art',noise:1,file_name:'a.png',files_size:3,file_width:1,file_height:1,input:calls[1]});
   return Response.json({status:'ok',info:id});
  }
  if(path.includes('/free?'))return Response.json({[id]:['success','https://cdn.example.org/image.png']});
  throw Error('unexpected request');
 };
 const provider=createPrimaryAdapter(mock,async()=>{});
 assert.deepEqual(await provider.create(input,signal()),{state:'queued',taskId:id});
 assert.deepEqual(await provider.status(id,signal()),{state:'success',taskId:id,resultUrl:'https://cdn.example.org/image.png'});
 assert.deepEqual(methods,['GET','PUT','POST','GET','DELETE']);
 assert.equal(calls.length,5);
});
test('ambiguous task rejection does not delete source or retry create',async()=>{
 let creates=0,deletes=0;
 const mock:typeof fetch=async(url,init)=>{
  if(String(url).endsWith('/conf'))return Response.json(config);
  if(init?.method==='PUT')return new Response(null);
  if(init?.method==='DELETE'){deletes++;return new Response(null);}
  creates++;return Response.json({status:'failed',info:'not accepted'});
 };
 await assert.rejects(createPrimaryAdapter(mock,async()=>{}).create(input,signal()),{code:'BIGJPG_TASK_REJECTED',outcome:'unknown'});
 assert.equal(creates,1);assert.equal(deletes,0);
});
test('stopped polls release tracking slots without deleting potentially active uploads',async()=>{
 let taskCount=0;
 const uploads:string[]=[];
 const deleted:string[]=[];
 const mock:typeof fetch=async(url,init)=>{
  const path=String(url);
  if(path.endsWith('/conf'))return Response.json(config);
  if(init?.method==='PUT'){uploads.push(path);return new Response(null);}
  if(init?.method==='DELETE'){deleted.push(path);return new Response(null,{status:204});}
  if(path.endsWith('/task'))return Response.json({status:'ok',info:(++taskCount).toString(16).padStart(32,'0')});
  const taskId=taskCount.toString(16).padStart(32,'0');
  return Response.json({[taskId]:['error']});
 };
 const provider=createPrimaryAdapter(mock,async()=>{});
 for(let i=0;i<32;i++){
  const controller=new AbortController();
  await provider.create(input,controller.signal);
  controller.abort();
 }
 assert.deepEqual(deleted,[]);
 const active=await provider.create(input,signal());
 assert.equal((await provider.status(active.taskId,signal())).state,'failed');
 assert.deepEqual(deleted,[uploads[32]]);
});
test('status validates task and result URL',()=>{
 assert.throws(()=>parseStatus({},'invalid'));
 assert.throws(()=>parseStatus({[id]:['success','http://example.org/a']},id));
 assert.deepEqual(parseStatus({[id]:['error']},id),{state:'failed',taskId:id,code:'BIGJPG_PROVIDER_FAILED'});
});
