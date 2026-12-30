let refreshing:Promise<boolean>|null=null;
async function refresh(){
 if(!refreshing)refreshing=fetch('/api/auth/refresh',{method:'POST',credentials:'same-origin'}).then(r=>r.ok).finally(()=>{refreshing=null});
 return refreshing;
}
export async function api(path:string,body?:unknown,signal?:AbortSignal){
 const init:RequestInit={credentials:'same-origin',signal,...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})};
 let r=await fetch('/api/'+path,init);
 if(r.status===401&&!path.startsWith('auth/')&&await refresh())r=await fetch('/api/'+path,init);
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('API_RESPONSE_INVALID');
 const d=await r.json();
 if(!r.ok)throw Error(d.error||'Permintaan gagal');
 return d;
}
