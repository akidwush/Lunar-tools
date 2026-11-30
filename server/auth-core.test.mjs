import test from 'node:test';import assert from 'node:assert/strict';import {readCookie,sessionCookies,validPassword,validateChange} from './auth-core.mjs';
test('cookie parser preserves token',()=>assert.equal(readCookie({headers:{cookie:'x=1; __Host-lunar=abc.def'}},'__Host-lunar'),'abc.def'));
test('cookies are secure',()=>{for(const c of sessionCookies({access_token:'a',refresh_token:'b',expires_in:3600}))assert.match(c,/HttpOnly; Secure; SameSite=Strict/);});
test('reject weak password and super admin promotion',()=>{assert.equal(validPassword('123'),false);assert.equal(validateChange({id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',suspended:false,vvip_until:null,authority:'super_admin'}),false);});
