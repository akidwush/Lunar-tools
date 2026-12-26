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
