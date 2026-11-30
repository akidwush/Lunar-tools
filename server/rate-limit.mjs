/**
 * Fixed-window rate limiter. Nginx supplies X-Real-IP only after normalizing
 * the trusted TLS reverse proxy's address; public user headers are never used.
 * In a standalone API deployment, TRUST_PROXY must remain disabled.
 */
import {isIP} from 'node:net';
const DEFAULT_LIMITS=Object.freeze({auth:20,trace:6});
export function clientAddress(req,{trustProxy=false}={}){
 const peer=String(req.socket?.remoteAddress||'unknown');
 if(!trustProxy)return peer;
 const header=req.headers?.['x-real-ip'];
 const candidate=typeof header==='string'?header.trim():'';
 return isIP(candidate)?candidate:peer;
}
export function createRateLimiter({trustProxy=false,limits=DEFAULT_LIMITS,now=Date.now,windowMs=60000,maxBuckets=10000}={}){
 const buckets=new Map();
 let calls=0;
 const prune=(time)=>{for(const [key,value] of buckets)if(value.until<=time)buckets.delete(key)};
 return {
  check(req,scope='auth'){
   const limit=limits[scope];
   if(!Number.isSafeInteger(limit)||limit<1)throw Error('INVALID_RATE_SCOPE');
   const time=now(),key=scope+':'+clientAddress(req,{trustProxy});
   if(++calls%64===0||buckets.size>=maxBuckets)prune(time);
   let entry=buckets.get(key);
   if(!entry){
    if(buckets.size>=maxBuckets)throw Object.assign(new Error('RATE_LIMITED'),{status:429});
    entry={count:0,until:time+windowMs};
    buckets.set(key,entry);
   }else if(entry.until<=time){entry={count:0,until:time+windowMs};buckets.set(key,entry)}
   if(++entry.count>limit)throw Object.assign(new Error('RATE_LIMITED'),{status:429});
  },
  size(){return buckets.size}
 };
}
