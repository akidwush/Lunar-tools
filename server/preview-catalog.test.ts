import test from 'node:test';
import assert from 'node:assert/strict';
import {previewEnabled,previewEntries} from './preview-catalog.ts';
const env={VERCEL:'1',VERCEL_ENV:'preview'};
const owner={admin:true,authority:'super_admin',user:{id:'fixture'},role:'vvip'};
test('preview projection requires authenticated owner and exact Vercel preview environment',()=>{
 assert.equal(previewEnabled(env,owner),true);
 for(const e of [{},{VERCEL:'1',VERCEL_ENV:'production'},{VERCEL_ENV:'preview'},{VERCEL:'1',VERCEL_ENV:'development'}])assert.equal(previewEnabled(e,owner),false);
 for(const ctx of [{...owner,admin:false},{...owner,authority:'admin'},{...owner,user:null},{...owner,role:'suspended'}])assert.equal(previewEnabled(env,ctx),false);
});
test('only missing implemented IDs in active existing categories appear in preview',()=>{
 const categories=[{id:'tools',active:true},{id:'converter',active:true}];
 const rows=previewEntries([{id:'auto-trace'}],categories);
 assert.deepEqual(rows.map(t=>t.id),['image-upscale']);
 assert.equal(rows[0].preview_only,true);
 assert.equal(rows[0].access_policy,'member');
 assert.deepEqual(previewEntries([{id:'auto-trace'},{id:'image-upscale'}],categories),[]);
 assert.deepEqual(previewEntries([{id:'auto-trace'}],[{id:'tools',active:false}]),[]);
});
