import {test} from 'node:test';import assert from 'node:assert/strict';
import {implementedTools} from './manifest.ts';import {validateRegistry} from './registry-validator.ts';
test('manifest valid and missing registry rejected',()=>{assert.deepEqual(validateRegistry(implementedTools,['auto-trace'],['auto-trace']),[]);assert.equal(validateRegistry(implementedTools,[],[]).length,2)});
test('duplicate and orphan rejected',()=>{assert.ok(validateRegistry([...implementedTools,...implementedTools],['auto-trace','orphan'],['auto-trace']).some(e=>e.includes('DUPLICATE_ID')));assert.ok(validateRegistry(implementedTools,['orphan'],[]).some(e=>e.includes('REGISTRY_ORPHAN')))});
test('offline requires no server',()=>{assert.deepEqual(validateRegistry(implementedTools.map(t=>({...t,mode:'offline'})),['auto-trace'],[]),[])});
