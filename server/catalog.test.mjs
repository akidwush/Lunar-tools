import test from 'node:test';import assert from 'node:assert/strict';import {validCategory,validTool} from './catalog.mjs';import {canUse} from './policy.mjs';
const c={id:'tools',name:'Tools',active:true,sort_order:10,version:1};
test('category validation',()=>{assert.equal(validCategory(c),true);assert.equal(validCategory({...c,id:'all'}),false);assert.equal(validCategory({...c,version:-1}),false);});
test('tool validation',()=>{const t={...c,id:'test',category_id:'tools',access_policy:'vvip',maintenance:false,maintenance_message:''};assert.equal(validTool(t),true);assert.equal(validTool({...t,access_policy:'admin'}),false);assert.equal(validTool({...t,maintenance_message:'x'.repeat(301)}),false);});
test('maintenance blocks every tier',()=>{for(const r of ['guest','member','vvip','suspended'])assert.equal(canUse(r,{active:true,access_policy:'guest',maintenance:true},c),false);});
