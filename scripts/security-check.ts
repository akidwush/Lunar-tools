import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve,dirname,relative} from 'node:path';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const source=new Map(files.map(p=>[p,readFileSync(p,'utf8')]));
const findings:string[]=[];
const patterns=[/sb_secret_[A-Za-z0-9_-]{20,}/, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, /gh[pousr]_[A-Za-z0-9]{30,}/, /(?:postgres(?:ql)?|https?):\/\/[^\s/:]+:[^\s/@]+@/];
for(const [path,body] of source){
 if(!path.endsWith('.test.ts')&&patterns.some(p=>p.test(body)))findings.push(path+': credential pattern');
 if(path.startsWith('src/')&&/\.[cm]?tsx?$/.test(path)){
  for(const m of body.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"]([^'"]+)['"]/g)){
   const spec=m[1];if(!spec.startsWith('.'))continue;
   const target=relative(process.cwd(),resolve(dirname(path),spec));
   if(!target.startsWith('src/')&&!/^server\/tools\/manifest(?:\.ts)?$/.test(target))findings.push(path+': forbidden import boundary');
  }
 }
 const testFile=/(?:\.test|\.spec)\.tsx?$/.test(path);
 if(!testFile&&path!=='scripts/security-check.ts'&&/\.(?:ts|tsx|js|mjs|cjs|yml|yaml|json)$/.test(path)){
  const releaseModules=new Set(['scripts/catalog-release.ts','scripts/catalog-sync.ts','server/tools/catalog-sync.ts','server/tools/supabase-catalog-store.ts']);
  const ownerModule='server/tools/owner-catalog-sync.ts';
  if(!releaseModules.has(path)&&/\b(?:createMockCatalogStore|createSupabaseCatalogStore|createApprovedCatalogStore|syncCatalogWithRegistry|syncValidatedCatalog|planCatalogRegistration|syncCatalog|runCli|validateRelease)\b/.test(body))findings.push(path+': registration caller outside release boundary');
  if(!releaseModules.has(path)&&path!==ownerModule&&/\b(?:readCatalogSnapshot|planValidatedCatalog)\b/.test(body))findings.push(path+': registration planning outside server boundary');
  if(!releaseModules.has(path)&&path!==ownerModule&&/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"][^'"]*\/(?:catalog-release|catalog-sync|supabase-catalog-store)(?:\.ts)?['"]/.test(body))findings.push(path+': registration module outside release boundary');
  if(path!==ownerModule&&path!=='server/handler.ts'&&/\b(?:previewOwnerCatalog|confirmOwnerCatalog)\b|\/owner-catalog-sync(?:\.ts)?['"]/.test(body))findings.push(path+': owner registration caller outside admin boundary');
 }
 if(/createMockCatalogStore\s*\(/.test(body)&&!path.endsWith('.test.ts')&&path!=='server/tools/supabase-catalog-store.ts'&&path!=='scripts/security-check.ts')findings.push(path+': mock factory caller');
}
if(process.argv.includes('--dist')){
 function scan(dir:string){for(const entry of readdirSync(dir,{withFileTypes:true})){const path=dir+'/'+entry.name;if(entry.isDirectory())scan(path);else{const body=readFileSync(path,'utf8');if(/LUNAR_SECURITY_SENTINEL_2026|PRODUCTION_WRITE_BLOCKED|INSERT_UNCERTAIN|SUPABASE_SECRET_KEY|catalog-fixture\.invalid|\/rest\/v1\/|sb_secret_[A-Za-z0-9_-]{20,}/.test(body)||patterns.some(p=>p.test(body)))findings.push(path+': forbidden artifact marker');}}}
 scan('dist');
}
console.log('Tracked files inspected: '+files.length);
if(findings.length){for(const finding of findings)console.error(finding);process.exitCode=1;}
