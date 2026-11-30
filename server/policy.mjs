export function effectiveRole(user,profile,now=Date.now()){
 if(!user)return 'guest';
 if(profile?.suspended)return 'suspended';
 return profile?.vvip_until && Date.parse(profile.vvip_until)>now?'vvip':'member';
}
export function canUse(role,tool,category){
 if(!tool?.active||tool.maintenance===true||!category?.active||role==='suspended')return false;
 if(tool.access_policy==='guest')return ['guest','member','vvip'].includes(role);
 if(tool.access_policy==='member')return ['member','vvip'].includes(role);
 return tool.access_policy==='vvip'&&role==='vvip';
}
