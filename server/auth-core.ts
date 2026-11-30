export const validEmail=(v:unknown)=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const validPassword=(v:unknown)=>typeof v==='string'&&v.length>=12&&v.length<=128;
export const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function readCookie(req: {headers:{cookie?:string}},name:string){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||null;}
export const secureCookie=(name:string,value:string,age:number)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
export function sessionCookies(s:{access_token?:string;refresh_token?:string;expires_in?:unknown}){if(!s.access_token||!s.refresh_token)throw Error('INVALID_SESSION');return [secureCookie('__Host-lunar',s.access_token,Math.min(3600,Number(s.expires_in)||3600)),secureCookie('__Host-lunar-refresh',s.refresh_token,604800)];}
export const clearCookies=()=>[secureCookie('__Host-lunar','',0),secureCookie('__Host-lunar-refresh','',0)];
export function validateChange(b:Record<string,unknown>){return uuid(b.id)&&typeof b.suspended==='boolean'&&(b.vvip_until===null||typeof b.vvip_until==='string'&&Number.isFinite(Date.parse(b.vvip_until)))&&(b.authority===null||b.authority==='admin');}
