import test from 'node:test';
import assert from 'node:assert/strict';
import {clientAddress,createRateLimiter} from './rate-limit.ts';
const req=(client:string,peer='172.19.0.4')=>({socket:{remoteAddress:peer},headers:{'x-real-ip':client}});
test('trust proxy only when enabled and header is a valid single address',()=>{
 assert.equal(clientAddress(req('203.0.113.5')), '172.19.0.4');
 assert.equal(clientAddress(req('203.0.113.5'),{trustProxy:true}),'203.0.113.5');
 assert.equal(clientAddress(req('203.0.113.5, 127.0.0.1'),{trustProxy:true}),'172.19.0.4');
 assert.equal(clientAddress(req('nonsense'),{trustProxy:true}),'172.19.0.4');
});
test('separate proxied clients are not accidentally rate-limited together',()=>{
 const limiter=createRateLimiter({trustProxy:true,limits:{auth:1,trace:1}});
 limiter.check(req('198.51.100.1'),'auth');
 limiter.check(req('198.51.100.2'),'auth');
 assert.throws(()=>limiter.check(req('198.51.100.1'),'auth'),{status:429});
 limiter.check(req('198.51.100.1'),'trace');
 assert.throws(()=>limiter.check(req('198.51.100.1'),'trace'),{status:429});
});
test('windows expire and bucket count is bounded',()=>{
 let time=0;const limiter=createRateLimiter({now:()=>time,limits:{auth:1},maxBuckets:2,windowMs:100});
 limiter.check(req('ignored','one'));
 limiter.check(req('ignored','two'));
 assert.throws(()=>limiter.check(req('ignored','three')),{status:429});
 time=101;limiter.check(req('ignored','three'));
 assert.equal(limiter.size(),1);
});
