import { chooseLunarOption } from './lunar-picker';
import {expect,test,type BrowserContext,type Page} from '@playwright/test';

const origin=process.env.LUNAR_PLATFORM_TEST_ORIGIN??'http://127.0.0.1:5173';
const real=process.env.LUNAR_PLATFORM_TEST_DB==='1';
const owner='11111111-2222-4333-8444-555555555555';
const visitor='66666666-7777-4888-8999-000000000000';
const mail='member@example.invalid';
const brand='Lunar Studio Uji';
const notice='Jadwal studio untuk uji';
const favicon='https://example.invalid/fixture-favicon.svg';
const message='Bagikan langkah reproduksi laporan uji.';
const fixture={settings:{},version:1,announcements:[] as Record<string,unknown>[],reports:[] as Record<string,unknown>[]};

test.use({reducedMotion:'reduce'});

async function connect(context:BrowserContext,who:'owner'|'member'|'guest'){
 if(real){
  if(who!=='guest')await context.addCookies([{name:'__Host-lunar',value:who+'-fixture',url:origin.replace(/^http:/,'https:')+'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
  return;
 }
 await context.route('**/api/**',async route=>{
  const request=route.request();
  const url=new URL(request.url());
  const reply=(json:unknown,status=200)=>route.fulfill({json,status});
  const profile={suspended:false,vvip_until:'2099-06-01T00:00:00Z'};
  if(url.pathname==='/api/session')return reply(who==='guest'?{role:'guest',admin:false,user:null}:
   {role:'vvip',admin:who==='owner',user:{id:who==='owner'?owner:visitor,email:mail},profile});
  if(url.pathname==='/api/catalog')return reply({role:who==='guest'?'guest':'vvip',categories:[{id:'tools',name:'Tools'}],
   tools:[{id:'qr-generator',name:'QR Generator',category_id:'tools',access_policy:'guest',maintenance:false,allowed:true}]});
  if(url.pathname==='/api/tools/qr-generator')return 'maintenance' in fixture.settings&&fixture.settings.maintenance?
   reply({error:'SITE_MAINTENANCE'},503):reply({allowed:true});
  if(url.pathname==='/api/website'){
   const now=Date.now();
   return reply({settings:fixture.settings,announcements:fixture.announcements.filter(item=>item.status==='active'&&Date.parse(String(item.starts_at))<=now&&(!item.ends_at||Date.parse(String(item.ends_at))>now))});
  }
  if(url.pathname==='/api/feedback'){
   fixture.reports.push({...request.postDataJSON(),id:visitor,version:1,created_at:new Date().toISOString(),status:'new'});
   return reply({ok:true});
  }
  if(url.pathname.startsWith('/api/admin/')&&who!=='owner')return reply({error:'ADMIN_REQUIRED'},403);
  if(url.pathname==='/api/admin/catalog')return reply({tools:[],categories:[],canSync:false});
  if(url.pathname==='/api/admin/users')return reply({users:[],page:1,has_more:false});
  if(url.pathname==='/api/admin/overview')return reply({users:{total:4,vipActive:1,vipExpired:1,suspended:1},
   tools:{active:1,inactive:1,maintenance:1},categories:{active:4,inactive:0},service:{database:'reachable',maintenance:false}});
  if(url.pathname==='/api/admin/website'){
   if(request.method()==='POST'){fixture.settings=request.postDataJSON().config;fixture.version++;return reply({version:fixture.version})}
   return reply({config:fixture.settings,version:fixture.version});
  }
  if(url.pathname==='/api/admin/announcements'){
   if(request.method()==='POST'){
    const input=request.postDataJSON();
    const id=input.id??crypto.randomUUID();
    fixture.announcements=[...fixture.announcements.filter(item=>item.id!==id),{...input,id,version:input.version+1}];
    return reply({id});
   }
   return reply({items:fixture.announcements,page:1,hasMore:false});
  }
  if(url.pathname==='/api/admin/feedback'){
   if(request.method()==='POST'){fixture.reports=fixture.reports.map(report=>({...report,status:request.postDataJSON().status,version:2}));return reply({ok:true})}
   return reply({items:fixture.reports.filter(report=>!url.searchParams.get('status')||report.status===url.searchParams.get('status')),page:1,hasMore:false});
  }
  if(url.pathname==='/api/admin/audit')return reply({items:[{id:1,actor:owner,action:'website.save',entity_id:'website',created_at:new Date().toISOString()}],page:1,hasMore:false});
  return reply({error:'NOT_FOUND'},404);
 });
}
async function panel(page:Page,name:string){
 const menu=page.getByRole('button',{name:'Buka menu'});
 if(await menu.isVisible())await menu.click();
 await page.getByRole('navigation',{name:(await page.getByRole('dialog',{name:'Navigasi admin mobile'}).isVisible())?'Navigasi admin mobile':'Navigasi admin desktop',exact:true})
  .getByRole('button',{name,exact:true}).click();
 await expect(page.getByRole('heading',{name,level:1})).toBeVisible();
}
async function fits(page:Page){
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}

test('owner publishes site content and scheduled notices, reviews feedback and reads redacted audit',async({browser})=>{
 test.setTimeout(90000);
 const admin=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const publicContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await connect(admin,'owner');
 await connect(publicContext,'guest');
 for(const context of [admin,publicContext])await context.route(favicon,route=>route.fulfill({
  contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="7" fill="#8b5cf6"/></svg>',
 }));
 const page=await admin.newPage();
 const visitor=await publicContext.newPage();
 await page.goto(origin+'/atmin112');
 await expect(page.getByRole('heading',{name:'Management Pengguna',level:1})).toBeVisible();
 await panel(page,'Ringkasan');
 await expect(page.getByText('Total akun')).toBeVisible();
 await expect(page.getByText('VIP kedaluwarsa')).toBeVisible();
 await expect(page.getByText('Terhubung')).toBeVisible();
 await expect(page.getByText('Total akun').locator('..').locator('dd')).toHaveText('4');
 await panel(page,'Pengaturan Website');
 await page.getByLabel('Nama website').fill(brand);
 await page.getByLabel('About Developer').fill('Halaman pengelola untuk pengujian.');
 await page.getByLabel('Support Developer').fill('Kanal dukungan untuk pengujian.');
 await page.getByRole('button',{name:'Tambah tautan resmi'}).click();
 await page.getByLabel('Label tautan').fill('Kanal resmi uji');
 await page.getByLabel('URL resmi').fill('https://example.invalid/');
 await page.getByLabel('URL favicon').fill('http://example.invalid/fixture-favicon.svg');
 await page.getByRole('button',{name:'Pratinjau',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('URL HTTPS');
 await page.getByLabel('URL favicon').fill(favicon);
 await page.getByRole('button',{name:'Pratinjau',exact:true}).click();
 await expect(page.getByRole('region',{name:'Pratinjau website'})).toContainText(brand);
 await expect(page.getByRole('img',{name:'Pratinjau favicon'})).toHaveAttribute('src',favicon);
 await visitor.goto(origin+'/#/about');
 await expect(visitor.getByText('Halaman pengelola untuk pengujian.')).toHaveCount(0);
 await expect(visitor.locator('link[data-website-favicon]')).toHaveCount(0);
 await page.getByRole('button',{name:'Simpan pengaturan'}).click();
 await expect(page.getByRole('status')).toHaveText('Pengaturan disimpan.');
 await visitor.reload();
 await expect(visitor.getByText('Halaman pengelola untuk pengujian.')).toBeVisible();
 await expect(visitor.locator('link[rel=icon][data-website-favicon]')).toHaveAttribute('href',favicon);
 await visitor.goto(origin+'/#/support');
 await expect(visitor.getByText('Kanal dukungan untuk pengujian.')).toBeVisible();
 await expect(visitor.getByRole('link',{name:'Kanal resmi uji'})).toHaveAttribute('href','https://example.invalid/');
 await page.reload();
 await expect(page.getByRole('heading',{name:'Management Pengguna',level:1})).toBeVisible();
 await panel(page,'Pengaturan Website');
 await expect(page.getByLabel('Nama website')).toHaveValue(brand);
 await expect(page.getByLabel('URL favicon')).toHaveValue(favicon);
 await page.screenshot({path:'artifacts/platform/admin-website-390.png',fullPage:true});
 await page.getByLabel('Maintenance website').check();
 await page.getByLabel('Pesan maintenance').fill('Pemeliharaan untuk pengujian.');
 await page.getByRole('button',{name:'Pratinjau',exact:true}).click();
 await page.getByRole('button',{name:'Simpan pengaturan'}).click();
 await expect(page.getByRole('status')).toHaveText('Pengaturan disimpan.');
 await visitor.goto(origin+'/#/tools/qr-generator');
 await visitor.reload();
 await expect(visitor.getByText('Pemeliharaan untuk pengujian.')).toBeVisible();
 await page.getByLabel('Maintenance website').uncheck();
 await page.getByLabel('URL favicon').fill('');
 await page.getByRole('button',{name:'Pratinjau',exact:true}).click();
 await page.getByRole('button',{name:'Simpan pengaturan'}).click();
 await expect(page.getByRole('status')).toHaveText('Pengaturan disimpan.');
 await panel(page,'Pengumuman');
 for(const [title,start,status] of [[notice,'2020-01-01T00:00','active'],['Pengumuman masa depan','2099-01-01T00:00','active'],['Draf uji','2020-01-01T00:00','draft']]){
  await page.getByRole('button',{name:'Buat pengumuman'}).click();
  await expect(page.locator('input[type=datetime-local]:visible,select:visible')).toHaveCount(0);
  await page.getByLabel('Judul').fill(title);
  await page.getByLabel('Isi pengumuman').fill('Isi '+title);
  await page.getByLabel('Mulai (waktu lokal)').fill(start);
  await chooseLunarOption(page.getByRole('combobox',{name:'Status',exact:true}), status);
  await page.getByRole('button',{name:'Simpan pengumuman'}).click();
  await expect(page.getByRole('status').filter({hasText:'Pengumuman disimpan.'})).toBeVisible();
 }
 await visitor.goto(origin+'/#/menu');
 await expect(visitor.locator('link[data-website-favicon]')).toHaveCount(0);
 await visitor.getByRole('button',{name:'Pengumuman, 1 belum dibaca'}).click();
 await expect(visitor.getByRole('heading',{name:notice})).toBeVisible();
 await expect(visitor.getByRole('status')).toHaveText('1 belum dibaca');
 await expect(visitor.getByText('Pengumuman masa depan')).toHaveCount(0);
 await expect(visitor.getByText('Draf uji')).toHaveCount(0);
 for(const width of [360,390,412,1440]){
  await visitor.setViewportSize({width,height:900});
  await fits(visitor);
  if(width===360||width===1440)await visitor.screenshot({path:'artifacts/platform/announcements-'+width+'.png',fullPage:true});
 }
 await visitor.getByRole('button',{name:'Tandai dibaca: '+notice}).click();
 await expect(visitor.getByRole('status')).toHaveText('0 belum dibaca');
 await visitor.reload();
 await expect(visitor.getByRole('button',{name:'Sudah dibaca: '+notice})).toBeDisabled();
 expect(await visitor.evaluate(()=>JSON.parse(localStorage.getItem('lunar-library-v1')??'{}').announcementReads)).toEqual([
  {id:expect.any(String),version:1},
 ]);
 await visitor.goto(origin+'/#/menu');
 await expect(visitor.getByRole('button',{name:'Pengumuman',exact:true})).toBeVisible();
 await page.getByRole('button',{name:notice+' · Aktif'}).click();
 await page.getByLabel('Isi pengumuman').fill('Isi pengumuman versi kedua.');
 await page.getByRole('button',{name:'Simpan pengumuman'}).click();
 await expect(page.getByRole('status').filter({hasText:'Pengumuman disimpan.'})).toBeVisible();
 await visitor.reload();
 await visitor.getByRole('button',{name:'Pengumuman, 1 belum dibaca'}).click();
 await expect(visitor.getByText('Isi pengumuman versi kedua.')).toBeVisible();
 await expect(visitor.getByRole('button',{name:'Tandai dibaca: '+notice})).toBeEnabled();
 await visitor.setViewportSize({width:390,height:844});
 await visitor.screenshot({path:'artifacts/platform/announcement-unread-390.png',fullPage:true});
 await page.getByRole('button',{name:notice+' · Aktif'}).click();
 await chooseLunarOption(page.getByRole('combobox',{name:'Status',exact:true}), 'archived');
 await page.getByRole('button',{name:'Simpan pengumuman'}).click();
 await expect(page.getByRole('status').filter({hasText:'Pengumuman disimpan.'})).toBeVisible();
 await visitor.reload();
 await expect(visitor.getByText('Belum ada pengumuman aktif.')).toBeVisible();
 await visitor.goto(origin+'/#/feedback');
 await chooseLunarOption(visitor.getByRole('combobox',{name:'Jenis',exact:true}), 'bug');
 await visitor.getByLabel('Pesan').fill(message);
 await visitor.getByRole('button',{name:'Kirim laporan'}).click();
 await expect(visitor.getByRole('status')).toHaveText('Laporan diterima.');
 await panel(page,'Laporan Pengguna');
 await expect(page.getByText(message)).toBeVisible();
 await chooseLunarOption(page.getByRole('combobox',{name:'Status laporan',exact:true}), 'resolved');
 await page.getByRole('button',{name:'Simpan status'}).click();
 await expect(page.getByRole('status').filter({hasText:'Status laporan disimpan.'})).toBeVisible();
 await chooseLunarOption(page.getByRole('combobox',{name:'Filter status',exact:true}), 'resolved');
 await expect(page.getByText(message)).toBeVisible();
 await panel(page,'Log Audit');
 await chooseLunarOption(page.getByRole('combobox',{name:'Filter aktivitas',exact:true}), 'website.save');
 await expect(page.getByText('website',{exact:true}).last()).toBeVisible();
 await expect(page.getByText('private_fixture_token')).toHaveCount(0);
 for(const width of [360,390,412,1440]){
  await page.setViewportSize({width,height:900});
  await fits(page);
 }
 await page.screenshot({path:'artifacts/platform/admin-audit-1440.png',fullPage:true});
 if(real){
  const response=await publicContext.request.get(origin+'/api/admin/audit');
  expect(response.status()).toBe(401);
 }
 await Promise.all([admin.close(),publicContext.close()]);
});

test('member profile keeps recent tools and downloads after removing favorites',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await connect(context,'member');
 const page=await context.newPage();
 await page.goto(origin+'/#/profile');
 await expect(page.getByText(mail)).toBeVisible();
 await expect(page.getByText('VIP berlaku sampai')).toBeVisible();
 await page.evaluate(()=>{
  const legacy={tool:'qr-generator',name:'legacy.png',at:1700000000000};
  localStorage.setItem('lunar-library-v1',JSON.stringify({
   favorites:['qr-generator'],downloads:[legacy,legacy],announcementReads:[{id:'old-notice',version:2}],
  }));
 });
 await page.goto(origin+'/#/menu');
 await expect(page.getByRole('heading',{name:'Saya',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/koleksi|favorit/i})).toHaveCount(0);
 await expect(page.getByText('Belum ada tool yang digunakan.')).toBeVisible();
 await page.goto(origin+'/#/tools/qr-generator');
 await page.locator('input[name=url]').fill('example.org');
 await expect(page.getByRole('button',{name:/favorit/i})).toHaveCount(0);
 await page.getByRole('button',{name:'Buat QR'}).click();
 const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Unduh PNG'}).click()]);
 expect(file.suggestedFilename()).toBe('qr.png');
 expect(await file.failure()).toBeNull();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('lunar-library-v1')??'{}'));
 expect(Object.keys(saved).sort()).toEqual(['announcementReads','downloads','recent']);
 expect(saved.announcementReads).toEqual([{id:'old-notice',version:2}]);
 expect(saved.recent).toEqual(['qr-generator']);
 await page.goto(origin+'/#/history');
 await page.reload();
 await expect(page.getByText('qr.png')).toBeVisible();
 await expect(page.getByRole('link',{name:/unduh/i})).toHaveCount(0);
 const legacy=page.getByRole('button',{name:'Hapus dari riwayat: legacy.png'});
 await expect(legacy).toHaveCount(2);
 await legacy.first().click();
 await page.reload();
 await expect(legacy).toHaveCount(1);
 await expect(page.getByText('qr.png')).toBeVisible();
 await page.getByRole('button',{name:'Hapus dari riwayat: qr.png'}).click();
 await expect(page.getByText('qr.png')).toHaveCount(0);
 await expect(legacy).toHaveCount(1);
 await page.screenshot({path:'artifacts/platform/history-390.png',fullPage:true});
 await page.getByRole('button',{name:'Bersihkan riwayat'}).click();
 await expect(page.getByText('Belum ada unduhan yang dimulai dari browser ini.')).toBeVisible();
 await page.goto(origin+'/#/library');
 await expect(page.getByRole('heading',{name:'Halaman tidak tersedia'})).toBeVisible();
 await page.goto(origin+'/#/menu');
 await expect(page.getByRole('region',{name:'Aktivitas saya'}).getByRole('button',{name:'QR Generator'})).toBeVisible();
 for(const width of [360,390,412,1440]){
  await page.setViewportSize({width,height:844});
  await fits(page);
  if(width===390||width===1440)await page.screenshot({path:`artifacts/platform/menu-without-collection-${width}.png`,fullPage:true});
 }
 await page.getByRole('navigation',{name:'Menu utama'}).getByRole('button',{name:'Riwayat Unduhan'}).click();
 await expect(page.getByRole('heading',{name:'Riwayat Unduhan'})).toBeVisible();
 if(real)expect((await context.request.get(origin+'/api/admin/feedback')).status()).toBe(403);
 await context.close();
});


test('visible announcement center and menu follow the server schedule without reload',async({browser,page})=>{
 const ownerContext=await browser.newContext();
 try{
  await connect(ownerContext,'owner');
  await connect(page.context(),'guest');
  const editor=await ownerContext.newPage();
  await editor.goto(origin+'/atmin112');
  await expect(editor.getByRole('heading',{name:'Management Pengguna',level:1})).toBeVisible();
  const title='Pengumuman dengan jadwal aktif';
  async function save(id:string|null,version:number,startsAt:string,endsAt:string|null){
   return editor.evaluate(async input=>{
    const response=await fetch('/api/admin/announcements',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    if(!response.ok)throw Error('Fixture announcement rejected: '+response.status);
    const result:{id:string}=await response.json();
    return result.id;
   },{id,version,title,body:'Jadwal diuji dari sesi owner.',status:'active',starts_at:startsAt,ends_at:endsAt});
  }
  const past='2020-01-01T00:00:00Z';
  const id=await save(null,0,'2099-01-01T00:00:00Z',null);
  await page.setViewportSize({width:390,height:844});
  await page.bringToFront();
  await page.clock.install();
  await page.goto(origin+'/#/announcements');
  await expect(page.getByText('Belum ada pengumuman aktif.')).toBeVisible();

  await save(id,1,past,null);
  await page.clock.fastForward(30_000);
  await expect(page.getByRole('heading',{name:title})).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('1 belum dibaca');
  await page.screenshot({path:'artifacts/platform/announcement-schedule-390.png',fullPage:true});

  await page.setViewportSize({width:1440,height:900});
  await page.goto(origin+'/#/menu');
  await expect(page.getByRole('button',{name:'Pengumuman, 1 belum dibaca'})).toBeVisible();
  await page.screenshot({path:'artifacts/platform/announcement-schedule-menu-1440.png',fullPage:true});
  await save(id,2,past,'2021-01-01T00:00:00Z');
  await page.clock.fastForward(30_000);
  await expect(page.getByRole('button',{name:'Pengumuman',exact:true})).toBeVisible();

  let websiteReads=0;
  page.on('request',request=>{if(new URL(request.url()).pathname==='/api/website')websiteReads++});
  await page.getByRole('button',{name:'Riwayat Unduhan',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Riwayat Unduhan'})).toBeVisible();
  await page.clock.fastForward(30_000);
  expect(websiteReads).toBe(0);
 }finally{await ownerContext.close()}
});

test.describe('login from a tool',()=>{
 test.skip(real,'Uses an isolated authentication fixture');
 const toolId='qr-generator';
 const toolName='QR Generator';

 async function authFixture(page:Page,permitMember:boolean){
  let signedIn=false;
  await page.route('**/api/**',route=>{
   const request=route.request();
   const path=new URL(request.url()).pathname;
   if(path==='/api/catalog')return route.fulfill({json:{
    role:signedIn?'member':'guest',
    categories:[{id:'tools',name:'Tools'}],
    tools:[{id:toolId,name:toolName,category_id:'tools',access_policy:permitMember?'member':'vvip',maintenance:false,allowed:signedIn&&permitMember}],
   }});
   if(path==='/api/tools/'+toolId)return signedIn&&permitMember
    ? route.fulfill({json:{allowed:true}})
    : route.fulfill({status:403,json:{error:'TOOL_ACCESS_DENIED'}});
   if(path==='/api/auth/login'){
    expect(request.method()).toBe('POST');
    const {email,password}=request.postDataJSON();
    expect(email).toBe('fixture@example.invalid');
    if(password!=='fixture-password')return route.fulfill({status:401,json:{error:'INVALID_CREDENTIALS'}});
    signedIn=true;
    return route.fulfill({json:{ok:true}});
   }
   if(path==='/api/website')return route.fulfill({json:{settings:{},announcements:[]}});
   return route.fulfill({status:404,json:{error:'NOT_FOUND'}});
  });
 }

 async function submitLogin(page:Page,password='fixture-password'){
  await page.getByLabel('Email').fill('fixture@example.invalid');
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.locator('form').getByRole('button',{name:'Masuk',exact:true}).click();
 }

 test('mobile users return to the selected tool and can export after sign-in',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  try{
   const page=await context.newPage();
   await authFixture(page,true);
   await page.goto(origin+'/');
   await page.getByRole('button',{name:/QR Generator/}).tap();
   await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
   await page.getByRole('link',{name:'Masuk / ganti akun'}).tap();
   await submitLogin(page,'incorrect');
   await expect(page.getByRole('alert')).toHaveText('Email atau password tidak valid.');
   await submitLogin(page);
   await expect(page).toHaveURL(origin+'/#/tools/'+toolId);
   await page.locator('input[name=url]').fill('example.org');
   await page.getByRole('button',{name:'Buat QR'}).tap();
   const [png]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Unduh PNG'}).tap()]);
   const {default:sharp}=await import('sharp');
   expect(await sharp(await png.path()).metadata()).toMatchObject({format:'png'});
   expect(png.suggestedFilename()).toBe('qr.png');
   await fits(page);
   await page.screenshot({path:'artifacts/platform/mobile-resumed-tool-390.png',fullPage:true});
  }finally{
   await context.close();
  }
 });

 test('returning to a tool still requires its own access and unrelated destinations are ignored',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await authFixture(page,false);
  await page.goto(origin+'/#/tools/'+toolId);
  await page.getByRole('link',{name:'Masuk / ganti akun'}).click();
  await submitLogin(page);
  await expect(page).toHaveURL(origin+'/#/tools/'+toolId);
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  await expect(page.locator('.local-tool')).toHaveCount(0);
  await page.screenshot({path:'artifacts/platform/desktop-resumed-tool-denied-1440.png',fullPage:true});

  await page.goto(origin+'/login?tool='+encodeURIComponent('https://example.invalid/'));
  await submitLogin(page);
  await expect(page).toHaveURL(origin+'/');
  await expect(page.getByRole('button',{name:/QR Generator/})).toBeVisible();
  await fits(page);
 });
});
