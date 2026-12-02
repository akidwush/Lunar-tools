import {test,expect,type Page} from '@playwright/test';
import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

const id='image-hd-enhancer-v4';
const title='Lunar Image HD Enhancer V4';
const source=()=>sharp({create:{width:20,height:16,channels:4,background:'#a246de80'}}).png().toBuffer();

async function mount(page:Page){
 const original=await source();
 const output=await sharp({create:{width:30,height:24,channels:4,background:'#6448dca0'}}).png().toBuffer();
 const tool={id,name:title,category_id:'tools',access_policy:'member',allowed:true,active:true,maintenance:false,sort_order:0};
 const requests:Record<string,unknown>[]=[];
 let pause=false;
 let fail=false;
 let release=()=>{};
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/catalog')return route.fulfill({json:{role:'member',categories:[{id:'tools',name:'Tools',sort_order:0}],tools:[tool]}});
  if(path==='/api/tools/'+id)return route.fulfill({json:{allowed:true,tool}});
  if(path.endsWith('/config'))return route.fulfill({json:{upload:true,vector:true,url:true,temporaryUpload:true}});
  if(path.endsWith('/execute')){
   const body=route.request().postDataJSON();
   requests.push(body);
   if(pause)await new Promise<void>(resolve=>{release=resolve;});
   if(fail)return route.fulfill({status:429,json:{error:'HD4_RATE_LIMITED'}});
   const urlMode=body.mode==='url';
   await route.fulfill({body:urlMode?Buffer.concat([output,original]):output,headers:{'Content-Type':urlMode?'application/octet-stream':'image/png','X-Lunar-Image-Metadata':JSON.stringify({
    format:'png',engine:body.mode==='url'?'hd4-url':'vector-ink-upscale',status:'upscaled',
    actualScale:1.5,originalScale:1.5,outputWidth:30,outputHeight:24,inputWidth:20,inputHeight:16,bytes:output.length,
    ...(urlMode?{originalFormat:'png',originalBytes:original.length}:{}),
   })}}).catch(()=>{});
   return;
  }
  await route.fulfill({json:{role:'member',user:null,admin:false}});
 });
 await page.goto('http://127.0.0.1:5173');
 await page.getByRole('button',{name:new RegExp(title)}).click();
 await expect(page.getByRole('region',{name:title})).toBeVisible();
 await expect(page.getByText('Gambar diproses oleh provider eksternal.')).toBeVisible();
 return {original,requests,hold:()=>{pause=true;},release:()=>{pause=false;release();},fail:()=>{fail=true;}};
}

for(const width of [360,390,412,1440]){
 test('workspace workflow '+width,async({browser})=>{
  const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<500,reducedMotion:'reduce',acceptDownloads:true});
  const page=await context.newPage();
  const fixture=await mount(page);
  await page.locator('input[type=file]').setInputFiles({name:'source.png',mimeType:'image/png',buffer:fixture.original});
  await expect(page.getByText('Resolusi meningkat')).toBeVisible();
  expect(fixture.requests).toHaveLength(1);
  expect(fixture.requests[0].imageData).toBe('data:image/png;base64,'+fixture.original.toString('base64'));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const compare=page.getByRole('slider',{name:'Perbandingan gambar'});
  await compare.focus();
  await page.keyboard.press('ArrowRight');
  await expect(compare).toHaveValue('51');
  await page.getByRole('button',{name:'Perbesar zoom'}).click();
  await expect(page.getByLabel('Zoom',{exact:true})).toHaveText('125%');
  const stage=page.getByLabel('Pratinjau gambar');
  const bounds=await stage.boundingBox();
  if(!bounds)throw Error('Workspace unavailable');
  const x=Math.round(bounds.x+bounds.width*.35),y=Math.round(bounds.y+bounds.height*.4);
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+24,y+12);
  await page.mouse.up();
  await expect(stage.locator('.upscale-image-layer')).toHaveAttribute('style',/translate\(24px, 12px\)/);
  if(width===390){
   const cdp=await context.newCDPSession(page);
   const touchPoints=[{x,y,id:1},{x:x+40,y,id:2}];
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[touchPoints[0],{x:x+80,y,id:2}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await expect(page.getByLabel('Zoom',{exact:true})).not.toHaveText('125%');
  }
  await page.getByRole('button',{name:'Sesuaikan canvas'}).click();
  await expect(page.getByLabel('Zoom',{exact:true})).toHaveText('100%');
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'Unduh'}).click()]);
  expect(download.suggestedFilename()).toBe('lunar-hd4.png');
  const path=await download.path();
  expect((await sharp(path??'').metadata()).width).toBe(30);
  if(process.env.LUNAR_HD4_SCREENSHOTS&&(width===390||width===1440)){
   await mkdir(process.env.LUNAR_HD4_SCREENSHOTS,{recursive:true});
   await page.screenshot({path:join(process.env.LUNAR_HD4_SCREENSHOTS,'hd4-'+width+'.png'),fullPage:true});
  }
  await page.getByRole('button',{name:'Reset',exact:true}).click();
  await expect(page.getByRole('link',{name:'Unduh'})).toHaveCount(0);
  await context.close();
 });
}

test('URL, cancelled request, stale result and error',async({page})=>{
 const fixture=await mount(page);
 await page.getByRole('button',{name:'URL',exact:true}).click();
 await page.getByLabel('URL gambar').fill('https://fixture.example.org/source.png');
 await page.getByRole('button',{name:'Enhance Image'}).click();
 await expect(page.getByText('HD4 URL',{exact:true})).toBeVisible();
 await expect(page.getByRole('img',{name:'Gambar asli'})).toHaveAttribute('src',/^blob:/);
 expect(fixture.requests).toHaveLength(1);
 fixture.hold();
 await page.getByRole('button',{name:'Enhance Image'}).click();
 await expect.poll(()=>fixture.requests.length).toBe(2);
 await page.getByRole('button',{name:'Batalkan'}).click();
 fixture.release();
 await expect(page.getByRole('link',{name:'Unduh'})).toHaveCount(0);
 fixture.fail();
 await page.getByRole('button',{name:'Enhance Image'}).click();
 await expect(page.getByRole('alert')).toHaveText('Batas permintaan tercapai. Coba lagi sebentar.');
});

test('preparation preserves small JPG, PNG and WebP and bounds oversized inputs',async({page})=>{
 await page.goto('http://127.0.0.1:5173');
 const paths='/src/tools/image-hd-enhancer-v4/prepare-upload.ts';
 const small=await Promise.all((['png','jpeg','webp'] as const).map(async mime=>{
  const data=await sharp({create:{width:20,height:16,channels:4,background:'#907bd180'}}).toFormat(mime).toBuffer();
  return {mime,data:data.toString('base64')};
 }));
 const oversized=await sharp({create:{width:1024,height:800,channels:4,background:'#8250eb80'}}).png({compressionLevel:0}).toBuffer();
 const oversizedDimensions=await sharp({create:{width:12_001,height:2,channels:3,background:'#f2e9ff'}}).png().toBuffer();
 const outcome=await page.evaluate(async({paths,small,oversized,oversizedDimensions})=>{
  const module:typeof import('../src/tools/image-hd-enhancer-v4/prepare-upload')=await import(paths);
  const file=(value:string,mime:string)=>new File([Uint8Array.from(atob(value),char=>char.charCodeAt(0))],'fixture',{type:'image/'+mime});
  const signal=()=>new AbortController().signal;
  const originals=await Promise.all(small.map(({mime,data})=>module.prepareUpload(file(data,mime),signal())));
  const sent=await module.prepareUpload(file(oversized,'png'),signal());
  const bitmap=await createImageBitmap(await (await fetch(sent.data)).blob());
  const canvas=document.createElement('canvas');canvas.width=1;canvas.height=1;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Missing canvas');
  ctx.drawImage(bitmap,0,0);bitmap.close();
  const alpha=ctx.getImageData(0,0,1,1).data[3];
  const controller=new AbortController();controller.abort();
  const failures=await Promise.all([
   module.prepareUpload(file(small[0].data,'gif'),signal()),
   module.prepareUpload(file('AAAA','png'),signal()),
   module.prepareUpload(file(oversizedDimensions,'png'),signal()),
   module.prepareUpload(file(small[0].data,'png'),controller.signal),
  ].map(promise=>promise.then(()=>false,()=>true)));
  return {originals,sent:{bytes:sent.bytes,mime:sent.mime,compressionApplied:sent.compressionApplied},alpha,failures};
 },{paths,small,oversized:oversized.toString('base64'),oversizedDimensions:oversizedDimensions.toString('base64')});
 expect(outcome.originals.map(item=>item.data)).toEqual(small.map(({mime,data})=>'data:image/'+mime+';base64,'+data));
 expect(outcome.sent).toMatchObject({mime:'image/png',compressionApplied:true});
 expect(outcome.sent.bytes).toBeLessThan(2_500_001);
 expect(outcome.alpha).toBe(128);
 expect(outcome.failures).toEqual([true,true,true,true]);
});

test('guest sees the owner-preview sign-in message when opening a visible card',async({page})=>{
 const tool={id,name:title,category_id:'tools',access_policy:'member',allowed:false,active:true,maintenance:false,sort_order:0};
 await page.route('**/api/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/catalog')return route.fulfill({json:{role:'guest',categories:[{id:'tools',name:'Tools',sort_order:0}],tools:[tool]}});
  if(path==='/api/tools/'+id)return route.fulfill({status:403,json:{error:'TOOL_PREVIEW_OWNER_REQUIRED'}});
  return route.fulfill({json:{role:'guest',user:null,admin:false}});
 });
 await page.goto('http://127.0.0.1:5173');
 await page.getByRole('button',{name:new RegExp(title)}).click();
 await expect(page.getByText('Pratinjau tool ini hanya dapat dibuka oleh owner.')).toBeVisible();
 await expect(page.getByRole('link',{name:'Masuk / ganti akun'})).toHaveAttribute('href','/login');
 await expect(page.getByText('Tool tidak ditemukan.')).toHaveCount(0);
});
