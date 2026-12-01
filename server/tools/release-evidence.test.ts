import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync,sign} from 'node:crypto';
import {buildDigest,verifyCiEvidence,verifyOwnerEvidence} from '../../scripts/release-evidence.ts';
test('build digest requires both outputs and detects byte changes',()=>{
 const root=mkdtempSync(join(tmpdir(),'lunar-artifact-'));
 try{assert.throws(()=>buildDigest(root));for(const dir of ['dist','build-server']){mkdirSync(join(root,dir));writeFileSync(join(root,dir,'output'),'original');}
 const first=buildDigest(root);assert.match(first,/^[a-f0-9]{64}$/);assert.equal(buildDigest(root),first);writeFileSync(join(root,'dist','output'),'modified');assert.notEqual(buildDigest(root),first);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('CI evidence requires exact repository commit and both successful workflows',async()=>{
 const commit='a'.repeat(40);
 const fixture=(sha:string,conclusion='success'):typeof fetch=>async(input)=>{const id=Number(String(input).split('/').pop());return Response.json({id,head_sha:sha,status:'completed',conclusion,path:'.github/workflows/'+(id===1?'core-check.yml':'browser-check.yml'),repository:{full_name:'akidwush/Lunar-tools'}});};
 assert.equal(await verifyCiEvidence(commit,[1,2],'fixture',fixture(commit)),true);
 assert.equal(await verifyCiEvidence(commit,[1,2],'fixture',fixture('b'.repeat(40))),false);
 assert.equal(await verifyCiEvidence(commit,[1,2],'fixture',fixture(commit,'failure')),false);
 assert.equal(await verifyCiEvidence(commit,[1,2],'',fixture(commit)),false);
});
test('owner approval signature binds all release fields and expiry',()=>{
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const binding={commit:'a'.repeat(40),target:'preview',artifact:'b'.repeat(64),fingerprint:'c'.repeat(64)};
 const evidence={...binding,repository:'akidwush/Lunar-tools',subject:'fixture-owner',expiresAt:2000,signature:''};
 evidence.signature=sign(null,Buffer.from(JSON.stringify(['lunar-owner-approval-v1',evidence.repository,evidence.subject,evidence.commit,evidence.target,evidence.artifact,evidence.fingerprint,evidence.expiresAt])),privateKey).toString('base64');
 const key=publicKey.export({type:'spki',format:'pem'}).toString();
 assert.equal(verifyOwnerEvidence(binding,evidence,'fixture-owner',key,1000),true);
 assert.equal(verifyOwnerEvidence({...binding,target:'production'},evidence,'fixture-owner',key,1000),false);
 assert.equal(verifyOwnerEvidence(binding,{...evidence,signature:'forged'},'fixture-owner',key,1000),false);
 assert.equal(verifyOwnerEvidence(binding,evidence,'fixture-owner',key,2000),false);
 assert.equal(verifyOwnerEvidence(binding,evidence,'','',1000),false);
});
