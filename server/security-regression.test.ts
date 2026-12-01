import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publicErrorMessage} from './handler.ts';
test('Docker context excludes environment variants and preserves template',()=>{
 const rules=readFileSync('.dockerignore','utf8').split(/\r?\n/);
 assert.ok(rules.includes('.env'));assert.ok(rules.includes('.env.*'));
 assert.ok(rules.indexOf('!.env.example')>rules.indexOf('.env.*'));
});
test('public error mapping rejects unknown internal messages',()=>{
 assert.equal(publicErrorMessage(Object.assign(new Error('synthetic internal credential'),{status:403})),'SERVICE_UNAVAILABLE');
 for(const code of ['ADMIN_REQUIRED','TOOL_MAINTENANCE','UPSTREAM_REJECTED','ADMIN_AUTHORITY_LOCKED'])assert.equal(publicErrorMessage(new Error(code)),code);
});
