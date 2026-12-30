import {test,expect} from '@playwright/test';
test('browser SVG sanitizer and ungroup preserve geometry and remove unsafe attributes',async({page})=>{
 await page.goto('http://127.0.0.1:5173');
 const result=await page.evaluate(async()=>{
  const path='/src/tools/auto-trace-core.ts';
  const core=await import(/* @vite-ignore */ path);
  const svg=core.sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" onload="alert(1)"><g transform="translate(2 3)" fill="red"><rect width="10" height="10"/></g><script>alert(1)</script></svg>');
  const flat=core.ungroupSvgString(svg);
  const doc=new DOMParser().parseFromString(flat.svg,'image/svg+xml');
  const rect=doc.querySelector('rect');
  return {flattened:flat.flattened,transform:rect?.getAttribute('transform'),fill:rect?.getAttribute('fill'),viewBox:doc.documentElement.getAttribute('viewBox'),unsafe:!!doc.querySelector('script,[onload]')};
 });
 expect(result).toEqual({flattened:1,transform:'translate(2 3)',fill:'red',viewBox:'0 0 100 100',unsafe:false});
});
test('PNG preprocessing retains original bytes for small alpha-capable input',async({page})=>{
 await page.goto('http://127.0.0.1:5173');
 const result=await page.evaluate(async()=>{
  const path='/src/tools/auto-trace-core.ts';
  const core=await import(/* @vite-ignore */ path);
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=24;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('No canvas');
  ctx.fillStyle='red';ctx.fillRect(0,0,12,12);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('No blob')),'image/png'));
  const file=new File([blob],'fixture.png',{type:'image/png'});
  const output=await core.preprocessColor(file);
  return {same:output.blob===file,width:output.width,height:output.height,base64:output.base64.length>0};
 });
 expect(result).toEqual({same:true,width:32,height:24,base64:true});
});
test('source metrics count explicit paints without external references',async({page})=>{
 await page.goto('http://127.0.0.1:5173')
 const stats=await page.evaluate(async()=>{
 const path='/src/tools/auto-trace-core.ts'
 const core=await import(path)
 const source='<svg xmlns="http://www.w3.org/2000/svg"><g fill="#ABC"><path style="fill:#abc;stroke:red"/><rect fill="url(#a)" stroke="none"/></g></svg>'
 return {...core.analyzeSvg(source),expected:new TextEncoder().encode(source).length}
 })
 expect(stats).toEqual({paths:2,groups:1,colors:2,size:stats.expected,expected:stats.expected})
})

test('Auto Trace records one local history entry for each actual SVG download', async ({ page }) => {
 const origin='http://127.0.0.1:5173';
 const {default:sharp}=await import('sharp');
 const {readFile}=await import('node:fs/promises');
 const bitmap=await sharp({create:{width:32,height:24,channels:4,background:'#aa3355'}}).png().toBuffer();
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24"><rect width="32" height="24" fill="#aa3355"/></svg>';
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/catalog')return route.fulfill({json:{
   role:'vvip',categories:[{id:'converter',name:'Converter'}],
   tools:[{id:'auto-trace',name:'Auto Trace',category_id:'converter',allowed:true,maintenance:false,access_policy:'vvip'}],
  }});
  if(path==='/api/tools/auto-trace')return route.fulfill({json:{allowed:true}});
  if(path==='/api/tools/auto-trace/config')return route.fulfill({json:{colorEnabled:true}});
  if(path==='/api/tools/auto-trace/execute'){
   expect(route.request().postDataJSON()).toMatchObject({action:'color-trace'});
   return route.fulfill({json:{ok:true,provider:'lunar-server',svg}});
  }
  return route.fulfill({json:{settings:{},announcements:[]}});
 });
 await page.goto(origin+'/#/tools/auto-trace');
 await page.locator('input[type=file]').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:bitmap});
 await page.getByRole('button',{name:'Auto Trace',exact:true}).click();
 const download=page.getByRole('button',{name:'Download SVG'});
 await expect(download).toBeVisible();
 const split=page.getByRole('slider',{name:'Batas original dan SVG'});
 await expect(split).toHaveCount(1);
 await expect(page.locator('[data-preview-split-range]')).toHaveCount(0);
 await split.press('End');
 await expect(split).toHaveAttribute('aria-valuenow','100');
 await split.press('ArrowLeft');
 await expect(split).toHaveAttribute('aria-valuenow','99');
 for(let i=0;i<2;i++){
  const [file]=await Promise.all([page.waitForEvent('download'),download.click()]);
  expect(file.suggestedFilename()).toBe('sample-lunar.svg');
  expect(await readFile(await file.path(),'utf8')).toContain('fill="#aa3355"');
 }
 await page.goto(origin+'/#/history');
 await page.reload();
 const entry=page.getByRole('button',{name:'Hapus dari riwayat: sample-lunar.svg'});
 await expect(entry).toHaveCount(2);
 await entry.first().click();
 await expect(entry).toHaveCount(1);
});
