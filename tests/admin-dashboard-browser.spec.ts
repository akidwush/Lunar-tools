import {test,expect,type Page} from '@playwright/test';
import {implementedTools} from '../server/tools/manifest.ts';

const owner='11111111-2222-4333-8444-555555555555';
const member='66666666-7777-4888-8999-000000000000';
const catalogCount=implementedTools.length;
const pendingCount=catalogCount-2;

async function mockAdmin(page:Page,{canSync=false}:{canSync?:boolean}={}){
 const users=[
  {id:owner,email:'owner@example.invalid',role:'vvip',authority:'super_admin',suspended:false,vvip_until:null},
  {id:member,email:'member@example.invalid',role:'member',authority:null,suspended:false,vvip_until:null}
 ];
 const tools=[
  {id:'auto-trace',name:'Auto Trace',category_id:'tools',access_policy:'vvip',active:true,sort_order:0,version:1,maintenance:false,maintenance_message:''},
  {id:'image-upscale',name:'Perbesar Gambar 4x',category_id:'tools',access_policy:'member',active:true,sort_order:1,version:3,maintenance:false,maintenance_message:''},
 ];
 const categories=[{id:'converter',name:'Converter',sort_order:1,active:true,version:1},{id:'tools',name:'Tools',sort_order:2,active:true,version:1}];
 const approval={fingerprint:'0'.repeat(64),confirmation:'1'.repeat(64),expiresAt:Date.now()+5*60_000};
 const pending=()=>implementedTools.filter(tool=>!tools.some(row=>row.id===tool.id)).map(tool=>({
  id:tool.id,name:tool.name,category_id:tool.registration.categoryId,access_policy:tool.registration.defaultAccess,
  active:tool.registration.defaultActive,maintenance:false,maintenance_message:'',sort_order:0,version:1,
 }));
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  const send=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(url.pathname==='/api/session')return send({role:'vvip',admin:true,authority:'super_admin',user:{id:owner,email:'owner@example.invalid'}});
  if(url.pathname==='/api/admin/catalog')return send({tools,categories,canSync,implementations:implementedTools.map(({id,name,registration})=>({id,name,category_id:registration.categoryId}))});
  if(url.pathname==='/api/admin/catalog-sync'&&canSync){
   const registrations=pending();
   if(route.request().method()==='GET')return send({registrations,blockers:[],approval:registrations.length?approval:null});
   expect(route.request().postDataJSON()).toEqual(approval);
   tools.push(...registrations);
   return send({results:registrations.map(({id})=>({id,status:'inserted'}))});
  }
  if(url.pathname==='/api/admin/users'&&route.request().method()==='GET'){
   const term=(url.searchParams.get('q')||'').trim().toLowerCase();
   const pageNumber=Number(url.searchParams.get('page')||1);
   const matches=users.filter(user=>user.email.toLowerCase().includes(term)||user.id.toLowerCase().includes(term));
   return send({users:matches.slice((pageNumber-1)*50,pageNumber*50),page:pageNumber,has_more:matches.length>pageNumber*50});
  }
  if(url.pathname==='/api/admin/tools'&&route.request().method()==='POST'){
   const change=route.request().postDataJSON();
   const tool=tools.find(item=>item.id===change.id);
   if(tool)Object.assign(tool,change,{version:tool.version+1});
   return send({ok:true});
  }
  if(url.pathname==='/api/admin/categories'&&route.request().method()==='POST'){
   const change=route.request().postDataJSON();
   if(change.name==='Konflik')return send({error:'UPSTREAM_REJECTED'},409);
   const category=categories.find(item=>item.id===change.id);
   if(category)Object.assign(category,change,{version:category.version+1});
   else categories.push({...change,version:1});
   return send({ok:true});
  }
  if(url.pathname==='/api/admin/users'&&route.request().method()==='POST'){
   const change=route.request().postDataJSON();
   const user=users.find(item=>item.id===change.id);
   if(user)Object.assign(user,{suspended:change.suspended,vvip_until:change.vvip_until,role:change.vvip_until?'vvip':'member'});
   return send({ok:true});
  }
  return send({error:'NOT_FOUND'},404);
 });
 await page.goto('http://127.0.0.1:5173/atmin112');
 await expect(page.getByRole('heading',{name:'Management Pengguna',level:1})).toBeVisible();
}

async function navigate(page:Page,name:string){
 const menu=page.getByRole('button',{name:'Buka menu'});
 const mobile=await menu.isVisible();
 if(mobile)await menu.click();
 const nav=page.getByRole('navigation',{name:mobile?'Navigasi admin mobile':'Navigasi admin desktop',exact:true});
 await expect(nav).toBeVisible();
 await nav.getByRole('button',{name,exact:true}).click();
 if(!mobile)await expect(nav.getByRole('button',{name,exact:true})).toHaveAttribute('aria-current','page');
 await expect(page.getByRole('heading',{name,level:1})).toBeVisible();
}

test('admin tools retain Auto Trace, edit existing entry and provide no manual-create UI',async({page})=>{
 await mockAdmin(page);
 await navigate(page,'Management Tools');
 await expect(page.getByRole('button',{name:/Tambah tool/i})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Sinkronkan Tool'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:/Auto Trace/})).toBeVisible();
 await page.getByRole('button',{name:/Auto Trace/}).click();
 await expect(page.getByRole('heading',{name:'Edit tool'})).toBeVisible();
 await expect(page.getByRole('textbox',{name:'Nama'})).toHaveValue('Auto Trace');
 await page.getByRole('button',{name:'Batal',exact:true}).click();
 await page.getByRole('searchbox',{name:'Cari tools'}).fill('missing');
 await expect(page.getByText('Tools tidak ditemukan')).toBeVisible();
 await page.getByRole('searchbox',{name:'Cari tools'}).fill('trace');
 await expect(page.getByRole('button',{name:/Auto Trace/})).toBeVisible();
});

test('mobile categories link to their filtered tools and report a retried save',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await mockAdmin(page,{canSync:true});
 await navigate(page,'Management Kategori');
 await page.getByRole('button',{name:/Lihat \d+ tool di Converter/}).click();
 await expect(page.getByRole('heading',{name:'Management Tools',level:2})).toBeFocused();
 await expect(page.getByRole('combobox',{name:'Filter kategori'})).toHaveValue('converter');
 await expect(page.getByText('Image to PNG',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/Auto Trace/})).toHaveCount(0);

 await navigate(page,'Management Kategori');
 await page.getByRole('button',{name:'Edit kategori Converter'}).click();
 await expect(page.getByRole('heading',{name:'Edit kategori'})).toBeFocused();
 const name=page.getByRole('textbox',{name:'Nama',exact:true});
 await name.fill('Konflik');
 await page.getByRole('button',{name:'Simpan',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Kategori belum tersimpan');
 await expect(name).toHaveValue('Konflik');
 await name.fill('Konverter');
 await page.getByRole('button',{name:'Simpan',exact:true}).click();
 await expect(page.getByText('Konverter disimpan.',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Edit kategori Konverter'})).toBeVisible();
 await page.screenshot({path:'artifacts/admin/mobile-390-category-navigation.png'});
});

test('mobile catalog filters registration and status with a focused editor and save feedback',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await mockAdmin(page,{canSync:true});
 await navigate(page,'Management Tools');
 const status=page.getByRole('combobox',{name:'Filter status'});
 const category=page.getByRole('combobox',{name:'Filter kategori'});
 const query=page.getByRole('searchbox',{name:'Cari tools'});
 await expect(page.getByText(catalogCount+' dari '+catalogCount+' tool',{exact:true})).toBeVisible();
 await status.selectOption('unregistered');
 await expect(page.getByText(pendingCount+' dari '+catalogCount+' tool',{exact:true})).toBeVisible();
 await category.selectOption('converter');
 await expect(page.getByText('4 dari '+catalogCount+' tool',{exact:true})).toBeVisible();
 await expect(page.getByText('Image to PNG',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/Image to PNG/})).toHaveCount(0);
 await query.fill('motion-2d');
 await expect(page.getByText('Tools tidak ditemukan')).toBeVisible();
 await category.selectOption('tools');
 await expect(page.getByText('Motion 2D',{exact:true})).toBeVisible();
 await expect(page.getByText('1 dari '+catalogCount+' tool',{exact:true})).toBeVisible();
 await page.screenshot({path:'artifacts/admin/mobile-390-filter-registration.png'});

 await query.fill('');
 await status.selectOption('active');
 await page.getByRole('button',{name:/Auto Trace.*VIP.*Aktif/i}).click();
 await expect(page.getByRole('heading',{name:'Edit tool'})).toBeFocused();
 await page.getByRole('checkbox',{name:'Maintenance',exact:true}).check();
 await page.getByRole('button',{name:'Simpan perubahan'}).click();
 await expect(page.getByText('Auto Trace disimpan.',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/Auto Trace/})).toHaveCount(0);
 await status.selectOption('maintenance');
 await expect(page.getByRole('button',{name:/Auto Trace.*VIP.*Maintenance/i})).toBeVisible();
});

for(const width of [360,390,412,768,1024,1440]){
 test('owner previews and confirms catalog registration at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await mockAdmin(page,{canSync:true});
  await navigate(page,'Management Tools');
  const open=page.getByRole('button',{name:'Sinkronkan Tool'});
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog=page.getByRole('dialog',{name:'Sinkronkan Tool'});
  await expect(dialog.getByRole('listitem')).toHaveCount(pendingCount);
  await expect(dialog.getByText('Motion 2D',{exact:true})).toHaveCount(1);
  await expect(dialog.getByText('Nonaktif',{exact:true})).toHaveCount(pendingCount);
  await expect(dialog.getByText('Tools · Member',{exact:true}).first()).toBeVisible();
  const kind=width<761?'mobile':'desktop';
  expect(await dialog.evaluate(el=>{
   const bounds=el.getBoundingClientRect();
   return el.scrollWidth<=el.clientWidth&&document.documentElement.scrollWidth<=innerWidth&&
    bounds.left>=10&&Math.abs(bounds.left-(innerWidth-bounds.right))<=1&&bounds.top>=10;
  })).toBe(true);
  await page.screenshot({path:'artifacts/admin/'+kind+'-'+width+'-sync-plan.png'});
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(open).toBeFocused();
  if(width!==390)return;

  await open.click();
  await dialog.getByRole('button',{name:'Daftarkan '+pendingCount+' tool nonaktif'}).click();
  await expect(dialog.getByRole('status')).toHaveText(pendingCount+' tool terdaftar.');
  await expect(dialog.getByText('Terdaftar',{exact:true})).toHaveCount(pendingCount);
  await page.screenshot({path:'artifacts/admin/mobile-390-sync-result.png'});
  await dialog.getByRole('button',{name:'Tutup'}).click();
  await expect(page.getByRole('button',{name:/Motion 2D.*Nonaktif/i})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:'Management Pengguna',level:1})).toBeVisible();
  await navigate(page,'Management Tools');
  await expect(page.getByRole('button',{name:/Auto Trace.*VIP.*Aktif/i})).toBeVisible();
  await page.getByRole('button',{name:/Motion 2D.*Nonaktif/i}).click();
  await page.getByRole('checkbox',{name:'Aktif',exact:true}).check();
  await page.getByRole('button',{name:'Simpan perubahan'}).click();
  await expect(page.getByRole('button',{name:/Motion 2D.*Member.*Aktif/i})).toBeVisible();
  await expect(page.getByRole('button',{name:/Motion 2D.*Nonaktif/i})).toHaveCount(0);
  await page.screenshot({path:'artifacts/admin/mobile-390-sync-activated.png',fullPage:true});
 });
}

test('user search supports actual email and UUID fields, owner cannot be edited',async({page})=>{
 await mockAdmin(page);
 await expect(page.getByText('member@example.invalid')).toBeVisible();
 await expect(page.getByText(member)).toBeVisible();
 const search=page.getByRole('searchbox',{name:'Cari pengguna'});
 await search.fill('member@example.invalid');
 await expect(page.locator('.admin-user-list')).toHaveAttribute('aria-busy','false');
 await expect(page.getByText('member@example.invalid')).toBeVisible();
 await expect(page.getByText('owner@example.invalid')).toHaveCount(0);
 await search.fill(member.slice(0,8));
 await expect(page.locator('.admin-user-list')).toHaveAttribute('aria-busy','false');
 await expect(page.getByText(member)).toBeVisible();
 await search.fill('');
 await expect(page.locator('.admin-user-list')).toHaveAttribute('aria-busy','false');
 await expect(page.getByRole('button',{name:/owner@example.invalid/})).toBeDisabled();
 await page.getByRole('button',{name:/member@example.invalid/}).click();
 await expect(page.getByText('Membership: Member')).toBeVisible();
 await expect(page.getByRole('combobox',{name:/otoritas/i})).toHaveCount(0);
});

for(const width of [360,390,412,768,1024,1440]){
 test('actual React admin layout has no horizontal overflow at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:900});
  await mockAdmin(page);
  await expect(page.getByText('member@example.invalid')).toBeVisible();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
  expect(overflow).toBe(false);
  const kind=width<=760?'mobile':'desktop';
  await page.screenshot({path:'artifacts/admin/'+kind+'-'+width+'-users.png',fullPage:true});
  if(width<=760){
   await page.getByRole('button',{name:'Buka menu'}).click();
   await expect(page.getByRole('dialog')).toBeVisible();
   await page.screenshot({path:'artifacts/admin/'+kind+'-'+width+'-drawer.png'});
   await page.keyboard.press('Escape');
   await expect(page.getByRole('dialog')).not.toBeVisible();
   await expect(page.getByRole('button',{name:'Buka menu'})).toBeFocused();
  }
  await page.getByRole('button',{name:/member@example.invalid/}).click();
  await page.screenshot({path:'artifacts/admin/'+kind+'-'+width+'-editor.png',fullPage:true});
  await page.getByRole('button',{name:'Batal'}).click();
  for(const [name,key] of [['Management Tools','tools'],['Management Kategori','categories']]){
   await navigate(page,name);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
   await page.screenshot({path:'artifacts/admin/'+kind+'-'+width+'-'+key+'.png',fullPage:true});
  }
 });
}
