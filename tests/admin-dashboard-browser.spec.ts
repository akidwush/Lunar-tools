import {test,expect,type Page} from '@playwright/test';

const owner='11111111-2222-4333-8444-555555555555';
const member='66666666-7777-4888-8999-000000000000';

async function mockAdmin(page:Page){
 const users=[
  {id:owner,email:'owner@example.invalid',role:'vvip',authority:'super_admin',suspended:false,vvip_until:null},
  {id:member,email:'member@example.invalid',role:'member',authority:null,suspended:false,vvip_until:null}
 ];
 const tools=[{id:'auto-trace',name:'Auto Trace',category_id:'converter',access_policy:'member',active:true,sort_order:1,version:1,maintenance:false,maintenance_message:''}];
 const categories=[{id:'converter',name:'Converter',sort_order:1,active:true,version:1}];
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  const send=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(url.pathname==='/api/session')return send({role:'vvip',admin:true,authority:'super_admin',user:{id:owner,email:'owner@example.invalid'}});
  if(url.pathname==='/api/admin/catalog')return send({tools,categories,implementations:[{id:'auto-trace',name:'Auto Trace'}]});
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
