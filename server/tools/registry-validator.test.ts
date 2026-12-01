import {test} from 'node:test';import assert from 'node:assert/strict';
import {toolPages} from '../../src/tools/registry.ts';
import {toolRegistry} from './registry.ts';
import {implementedTools} from './manifest.ts';import {validateRegistry} from './registry-validator.ts';
test('manifest valid and missing registry rejected',()=>{assert.deepEqual(validateRegistry(implementedTools,Object.keys(toolPages),toolRegistry),[]);assert.equal(validateRegistry(implementedTools,[],{}).length,2)});
test('duplicate and orphan rejected',()=>{assert.ok(validateRegistry([...implementedTools,...implementedTools],['auto-trace','orphan'],toolRegistry).some(e=>e.includes('DUPLICATE_ID')));assert.ok(validateRegistry(implementedTools,['orphan'],{}).some(e=>e.includes('REGISTRY_ORPHAN')))});
test('offline requires no server',()=>{assert.deepEqual(validateRegistry(implementedTools.map(t=>({...t,mode:'offline'})),['auto-trace'],{}),[])});

test('invalid adapter and payload rejected',()=>{const errors=validateRegistry(implementedTools,['auto-trace'],{'auto-trace':{maxBodyBytes:0}});assert.ok(errors.some(e=>e.includes('INVALID_EXECUTION_ADAPTER')));assert.ok(errors.some(e=>e.includes('INVALID_PAYLOAD_LIMIT')))});

test('invalid metadata rejected',()=>{const base=implementedTools[0];assert.ok(validateRegistry([{...base,id:'BAD',name:'',contractVersion:0}],Object.keys(toolPages),toolRegistry).some(e=>e.includes('INVALID_ID')));const errors=validateRegistry([{...base,name:'',contractVersion:0}],Object.keys(toolPages),toolRegistry);assert.ok(errors.some(e=>e.includes('INVALID_NAME')));assert.ok(errors.some(e=>e.includes('INVALID_VERSION')))});
