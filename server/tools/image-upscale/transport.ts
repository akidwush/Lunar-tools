import {lookup} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {isIP} from 'node:net';
import {trustedResult} from './providers/fallback.ts';

export function publicIPv4(address:string):boolean{
 if(isIP(address)!==4)return false;
 const [a,b,c]=address.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
export function allowedDestination(value:string,kind:'provider'|'result'|'hd4',approvedEndpoint?:string):URL{
 const url=new URL(value);
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash)throw Error('UPSCALE_DESTINATION');
 if(kind==='hd4'){if(!approvedEndpoint||url.href!==approvedEndpoint||url.search||isIP(url.hostname))throw Error('UPSCALE_DESTINATION');return url;}
 if(kind==='result'){trustedResult(value);return url;}
 if(url.hostname==='bigjpg.jpghd.com'||url.hostname==='bigjpg-ebon.vercel.app'||/^[a-z0-9-]+\.oss-[a-z0-9-]+\.aliyuncs\.com$/.test(url.hostname))return url;
 throw Error('UPSCALE_DESTINATION');
}
// IPv4-only fail-closed transport: IPv6 is never connected to.
export function createSecureTransport(kind:'provider'|'result'|'hd4',maxBytes:number,approvedEndpoint?:string):typeof fetch{
 return async(input,init)=>{
  if(typeof input!=='string'&&!(input instanceof URL))throw Error('UPSCALE_REQUEST_TYPE');
  const url=allowedDestination(String(input),kind,approvedEndpoint);
  const signal=AbortSignal.any([init?.signal??new AbortController().signal,AbortSignal.timeout(120000)]);
  signal.throwIfAborted();
  const addresses=await lookup(url.hostname,{all:true,family:4});
  signal.throwIfAborted();
  if(!addresses.length||addresses.some(a=>!publicIPv4(a.address)))throw Error('UPSCALE_DNS');
  const address=addresses[0].address;
  const headers=new Headers(init?.headers);
  headers.delete('host');headers.delete('connection');headers.delete('transfer-encoding');
  headers.set('accept-encoding','identity');
  const body=init?.body;
  if(body!=null&&typeof body!=='string'&&!Buffer.isBuffer(body))throw Error('UPSCALE_BODY_TYPE');
  if(body!=null)headers.set('content-length',String(Buffer.byteLength(body)));
  else headers.delete('content-length');
  return new Promise<Response>((resolve,reject)=>{
   const req=httpsRequest({hostname:address,servername:url.hostname,port:443,path:url.pathname+url.search,method:init?.method??'GET',headers:{...Object.fromEntries(Array.from((()=>{const pairs:[string,string][]=[];headers.forEach((v,k)=>pairs.push([k,v]));return pairs;})())),host:url.hostname},signal,agent:false,rejectUnauthorized:true},res=>{
    const status=res.statusCode??500;
    if(status>=300&&status<400){res.destroy();reject(Error('UPSCALE_REDIRECT'));return;}
    const chunks:Buffer[]=[];let size=0;
    res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>maxBytes){res.destroy(Error('UPSCALE_RESPONSE_LIMIT'));return;}chunks.push(chunk);});
    res.on('error',reject);
    res.on('aborted',()=>reject(Error('UPSCALE_RESPONSE_ABORTED')));
    res.on('end',()=>{
     try{
      const responseHeaders=new Headers();
      for(const [key,value] of Object.entries(res.headers))if(typeof value==='string')responseHeaders.set(key,value);
      if(responseHeaders.get('content-encoding')&&responseHeaders.get('content-encoding')!=='identity')throw Error('UPSCALE_ENCODING');
      resolve(new Response(status===204||status===205?null:Buffer.concat(chunks),{status,headers:responseHeaders}));
     }catch(e){reject(e);}
    });
   });
   req.on('error',reject);
   req.end(body??undefined);
  });
 };
}
