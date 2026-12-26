import {implementedTools} from './tools/manifest.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {previewEnabled,previewOwnerEnabled,previewEntries} from './preview-catalog.ts';
const env={VERCEL:'1',VERCEL_ENV:'preview'};
const owner={admin:true,authority:'super_admin',user:{id:'fixture'},role:'vvip'};
test('preview projection requires authenticated owner and exact Vercel preview environment',()=>{
 assert.equal(previewOwnerEnabled(env,owner),true);
 for(const e of [{},{VERCEL:'1',VERCEL_ENV:'production'},{VERCEL_ENV:'preview'},{VERCEL:'1',VERCEL_ENV:'development'}])assert.equal(previewOwnerEnabled(e,owner),false);
 for(const ctx of [{...owner,admin:false},{...owner,authority:'admin'},{...owner,user:null},{...owner,role:'suspended'}])assert.equal(previewOwnerEnabled(env,ctx),false);
});
test('only missing implemented IDs in active existing categories appear in preview',()=>{
 const categories=[{id:'tools',active:true},{id:'converter',active:true},{id:'eksternal',active:true}];
 const rows=previewEntries([{id:'auto-trace'}],categories);
 assert.deepEqual(rows.map(t=>t.id),implementedTools.slice(1).map(t=>t.id));
 assert.equal(rows[0].preview_only,true);
 assert.equal(rows[0].access_policy,'member');
 assert.deepEqual(previewEntries(implementedTools,categories),[]);
 assert.equal(previewEntries([],categories.filter(category=>category.id!=='eksternal')).some(tool=>tool.id==='motion-control'),false);
 assert.deepEqual(previewEntries([{id:'auto-trace'}],[{id:'tools',active:false}]),[]);
});

test('public preview visibility depends only on exact preview environment',()=>{assert.equal(previewEnabled(env),true);for(const e of [{},{VERCEL:'1',VERCEL_ENV:'production'},{VERCEL_ENV:'preview'}])assert.equal(previewEnabled(e),false);});
