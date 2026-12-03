const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');

const origin = 'http://127.0.0.1:8000';
const backend = 'https://stczajnyopbndppqlwww.supabase.co';
const fakeId = '00000000-0000-4000-8000-000000000001';
const user = { id: fakeId, email: 'fixture@example.test', aud: 'authenticated', role: 'authenticated' };
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

async function serveFixtures(page, role, enrolled) {
 await page.route('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', route => route.fulfill({
  path: process.env.TTRAIL_XLSX_PATH || '/tmp/ttrail-xlsx.full.min.js', contentType: 'application/javascript'
 }));
 await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/dist/umd/supabase.min.js', route => route.fulfill({
  path: process.env.TTRAIL_SUPABASE_PATH || '/workspace/.ttrail-tools/supabase.min.js', contentType: 'application/javascript'
 }));
 const calls = [];
 await page.route(backend+'/**', async route => {
  const request = route.request();
  const pathname = new URL(request.url()).pathname;
  calls.push(pathname);
  let json = [];
  if (pathname === '/auth/v1/otp') {
   assert.equal(request.postDataJSON().email, user.email);
   json = {};
  } else if (pathname === '/auth/v1/verify') {
   assert.equal(request.postDataJSON().token, '123456');
   const exp = Math.floor(Date.now()/1000)+3600;
   const access_token = [encode({alg:'HS256',typ:'JWT'}),encode({sub:fakeId,exp,aud:'authenticated'}),'fixture'].join('.');
   json = { access_token, refresh_token:'fixture-refresh', token_type:'bearer', expires_in:3600, expires_at:exp, user };
  } else if (pathname === '/auth/v1/user') {
   json = user;
  } else if (pathname === '/rest/v1/ttrail_athletes') {
   json = [{ id:fakeId, display_name:'Atleta sintético', sex:'H', season_size:'S', role, tcenter_enabled:enrolled }];
  } else if (pathname === '/rest/v1/rpc/ttrail_retos_annual') {
   json = [{ athlete_id:fakeId, display_name:'Atleta sintético', sex:'H', season_size:'S', participations:6,
    best_streak:6, podium_points:30, streak_points:4, points:64, recognition:'Bronce', category_rank:1 }];
  }
  await route.fulfill({ json });
 });
 return calls;
}

(async () => {
 const browser = await chromium.launch({executablePath:'/usr/bin/chromium', args:['--no-sandbox']});
 try {
  for (const [role,enrolled] of [['athlete',false],['athlete',true],['coach',false],['admin',false]]) {
   const page = await browser.newPage({viewport:{width:1280,height:900}});
   page.setDefaultTimeout(7000);
   const errors = [];
   page.on('pageerror', error => errors.push(error.message));
   const calls = await serveFixtures(page,role,enrolled);
   await page.goto(origin);
   await page.locator('#ttrailEmail').fill(user.email);
   await page.locator('#ttrailSendOtp').click();
   await page.locator('#ttrailOtp').fill('123456');
   await page.locator('#ttrailVerifyOtp').click();
   await page.waitForFunction(()=>document.getElementById('homeRetosPoints').textContent==='64');
   assert.equal(await page.locator('#homeMedal').innerText(),'Bronce');
   assert.equal(await page.locator('#adminNavBtn').isVisible(),role==='admin');
   assert.equal(await page.locator('#tcNav').isVisible(),enrolled||role!=='athlete');
   if (enrolled||role!=='athlete') {
    await page.locator('#tcNav').click();
    assert.equal(await page.locator('#t27CoachAttendance').isVisible(),role!=='athlete');
    assert.equal(await page.locator('#t27EventSubmit').isVisible(),enrolled);
    await page.locator('header nav').getByRole('button',{name:'Inicio',exact:true}).click();
   } else {
    assert.equal(calls.includes('/rest/v1/ttrail_tc_annual'),false);
   }
   await page.locator('#ttrailSignOut').click();
   await page.locator('#ttrailEmail').waitFor();
   assert.equal(await page.locator('#ttrailEmail').inputValue(),'');
   assert.equal(await page.locator('#ttrailEmailShown').textContent(),'');
   assert.equal(await page.locator('#homeRetosPoints').innerText(),'—');
   assert.equal(await page.locator('#adminNavBtn').isVisible(),false);
   assert.equal(await page.locator('#tcNav').isVisible(),false);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log('PASS: OTP simulado, dashboard, atleta inscrito y no inscrito, entrenador, administrador y cierre de sesión');
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
