import {test} from 'node:test';import assert from 'node:assert/strict';
import {toolPages} from '../../src/tools/registry.ts';
import {toolRegistry} from './registry.ts';
import {implementedTools} from './manifest.ts';import {validateRegistry} from './registry-validator.ts';
test('manifest valid and missing registry rejected',()=>{assert.deepEqual(validateRegistry(implementedTools,Object.keys(toolPages),toolRegistry),[]);assert.equal(validateRegistry(implementedTools,[],{}).length,implementedTools.length+implementedTools.filter(t=>t.mode==='online'||t.mode==='hybrid').length)});
test('duplicate and orphan rejected',()=>{assert.ok(validateRegistry([...implementedTools,...implementedTools],['auto-trace','orphan'],toolRegistry).some(e=>e.includes('DUPLICATE_ID')));assert.ok(validateRegistry(implementedTools,['orphan'],{}).some(e=>e.includes('REGISTRY_ORPHAN')))});
test('offline requires no server',()=>{assert.deepEqual(validateRegistry(implementedTools.map(t=>({...t,mode:'offline'})),Object.keys(toolPages),{}),[])});

test('invalid adapter and payload rejected',()=>{const errors=validateRegistry(implementedTools,['auto-trace'],{'auto-trace':{maxBodyBytes:0}});assert.ok(errors.some(e=>e.includes('INVALID_EXECUTION_ADAPTER')));assert.ok(errors.some(e=>e.includes('INVALID_PAYLOAD_LIMIT')))});

test('invalid metadata rejected',()=>{const base=implementedTools[0];assert.ok(validateRegistry([{...base,id:'BAD',name:'',contractVersion:0}],Object.keys(toolPages),toolRegistry).some(e=>e.includes('INVALID_ID')));const errors=validateRegistry([{...base,name:'',contractVersion:0}],Object.keys(toolPages),toolRegistry);assert.ok(errors.some(e=>e.includes('INVALID_NAME')));assert.ok(errors.some(e=>e.includes('INVALID_VERSION')))});

test('mode and registration defaults validated',()=>{const base=implementedTools[0];const invalid=JSON.parse(JSON.stringify({...base,mode:'invalid',registration:{...base.registration,defaultActive:true}}));const errors=validateRegistry([invalid],Object.keys(toolPages),toolRegistry);assert.ok(errors.some(e=>e.includes('INVALID_MODE')));assert.ok(errors.some(e=>e.includes('INVALID_REGISTRATION')))});
test('online and hybrid require valid server',()=>{for(const mode of ['online','hybrid'] as const){const defs=implementedTools.map(t=>t.mode==='online'||t.mode==='hybrid'?{...t,mode}:t);assert.deepEqual(validateRegistry(defs,Object.keys(toolPages),toolRegistry),[]);assert.ok(validateRegistry(defs,Object.keys(toolPages),{}).some(e=>e.includes('SERVER_IMPLEMENTATION_MISSING')))}});

test('browser-online registers in Tools without a server execution adapter',()=>{
 const definition=implementedTools.find(tool=>tool.id==='ai-image');
 assert.ok(definition);
 assert.deepEqual(definition.registration,{categoryId:'tools',defaultAccess:'member',defaultActive:false});
 assert.equal(definition.mode,'browser-online');
 assert.deepEqual(validateRegistry([definition],['ai-image'],{}),[]);
 assert.ok(validateRegistry([definition],['ai-image'],{'ai-image':toolRegistry['auto-trace']}).includes('ai-image:BROWSER_TOOL_SERVER_ADAPTER'));
});
