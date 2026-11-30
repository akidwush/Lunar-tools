export function effectiveRole(user:unknown,profile:{suspended?:boolean;vvip_until?:string|null}|null|undefined,now=Date.now(),admin?:{active?:boolean;authority?:string}|null){
 if(!user)return 'guest';
 if(profile?.suspended)return 'suspended';
 if(admin?.active===true&&['admin','super_admin'].includes(admin.authority||''))return 'vvip';
 return profile?.vvip_until && Date.parse(profile.vvip_until)>now?'vvip':'member';
}
export function canUse(role:string,tool:{active?:boolean;maintenance?:boolean;access_policy?:string}|null|undefined,category:{active?:boolean}|null|undefined){
 if(!tool?.active||tool.maintenance===true||!category?.active||role==='suspended')return false;
 if(tool.access_policy==='guest')return ['guest','member','vvip'].includes(role);
 if(tool.access_policy==='member')return ['member','vvip'].includes(role);
 return tool.access_policy==='vvip'&&role==='vvip';
}
