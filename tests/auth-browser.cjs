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
   json = [{ id:fakeId, display_name:'Atleta sintético', sex:'H', role, tcenter_enabled:enrolled }];
   if(role==='admin'&&!request.url().includes('id=eq.'))json.push(...[2,3].map(n=>({...json[0],display_name:'Álex',id:fakeId.slice(0,-1)+n})));
  } else if(pathname==='/rest/v1/ttrail_challenges'){
   json=['Tiempo','Distancia'].map((metric,i)=>({metric,description:'Texto Validación mediante foto',month:i+1,season:2027,id:'c'+i,title:'Fixture '+i,published_at:'2020-01-01'}));
  } else if(pathname==='/rest/v1/rpc/ttrail_admin_mark_history'){
   assert.equal(role,'admin');
   json=Array.from({length:request.postDataJSON().p_offset?1:101},(_,i)=>({
    batch:'Lote '+i,actor_name:'Admin',athlete_name:'Atleta',source:'ia',challenge_id:'c0',
    challenge_title:'Fixture',previous_mark:80,new_mark:85,recorded_at:'2026-12-01T10:00:00Z'}));
  } else if(pathname==='/rest/v1/rpc/ttrail_admin_save_athlete'){
   const body=request.postDataJSON();
   assert.equal(body.p_role,'coach');
   assert.equal(body.p_email,body.p_id?null:'alta@example.test');
   json=fakeId;
  } else if(pathname==='/functions/v1/ttrail-admin-athletes'){
   const body=request.postDataJSON();
   assert.equal(role,'admin');
   if(body.action==='create')assert.equal(body.email,'alta@example.test');
   else assert.equal(body.action,'invite');
   json={ok:true,message:'Invitación simulada'};
  } else if(pathname==='/rest/v1/rpc/ttrail_admin_import_marks'){
   const {p_rows,p_source,p_confirm}=request.postDataJSON();
   assert.equal(role,'admin');
   if(p_confirm){
    assert.equal(p_rows[0].expected,80);
    assert.deepEqual(p_rows.map(r=>r.mark),p_source==='manual'?[85]:[85,1500]);
   }
   json=p_rows.map((r,i)=>({...r,expected:i?null:80}));
  } else if (pathname === '/rest/v1/rpc/ttrail_retos_annual') {
   json = [{ athlete_id:fakeId, display_name:'Atleta sintético', sex:'H', participations:6,
    best_streak:6, podium_points:30, streak_points:4, points:64, annual_bonus:0, participation_points:30, category_rank:1 }];
  }
  await route.fulfill({ json });
 });
 return calls;
}

async function testImport(page){
 await page.locator('#adminNavBtn').click();
 const preview=page.locator('#t27PreviewImport'),commit=page.locator('#t27CommitImport');
 const panel=page.locator('#t27ImportPreview');
 assert.equal(await page.locator('[data-admin-tab]:visible').count(),4);
 assert.equal(await page.locator('[data-import-method]:visible').count(),3);
 assert.doesNotMatch(await page.innerText('#markAthlete'),/null/);
 assert.ok(await commit.isDisabled());
 await page.locator('#markValue').fill('01:25');
 await preview.click();
 await panel.getByText('01:25').waitFor();
 assert.match(await panel.innerText(),/01:20/);
 page.once('dialog',d=>d.dismiss());
 await commit.click();
 assert.equal(await commit.isEnabled(),true);
 page.once('dialog',d=>d.accept());
 await commit.click();
 await panel.getByText(/Marca aprobada/).waitFor();
 const data=[['año','mes','atleta','resultado'],[2027,1,'  ATLETA  sintetico','1:25'],[2027,2,'Atleta sintético','1,5 km']];
 await page.click('[data-import-method=file]');
 async function upload(rows,excel=false){
  const buffer=excel?Buffer.from(await page.evaluate(rows=>{
   const book=XLSX.utils.book_new();
   XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Pruebas');
   return Array.from(new Uint8Array(XLSX.write(book,{type:'array',bookType:'xlsx'})));
  },rows)):Buffer.from(rows.map(row=>row.join(';')).join('\n'));
  await page.setInputFiles('#t27ImportFile',{name:excel?'test.xlsx':'test.csv',mimeType:excel?'application/octet-stream':'text/csv',buffer});
  await preview.click();
 }
 await upload([...data,data[1]]);
 await panel.getByText(/duplicados/).waitFor();
 assert.ok(await commit.isDisabled());
 await upload([data[0],[2027,1,'Alex','1:22']]);
 await panel.getByText(/Nombre ambiguo/).waitFor();
 await panel.locator('select').selectOption({index:1});
 await panel.getByText('01:22').waitFor();
 for(const [excel,method] of [[false,'file'],[true,'file'],[false,'ia']]){
  await page.click('[data-import-method='+method+']');
  await page.setViewportSize({width:excel?390:1280,height:900});
  await upload(data,excel);
  await panel.getByText('1500 m').waitFor();
  assert.match(await panel.innerText(),/01:25/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  page.once('dialog',d=>d.accept());
  await commit.click();
  await panel.getByText(/2 marcas aprobadas/).waitFor();
 }
 await page.setViewportSize({width:1280,height:900});
 await page.locator('#t27HistoryNext:enabled').waitFor();
 assert.equal(await page.locator('#t27History tbody tr').count(),100);
 await page.click('#t27HistoryNext');
 await page.locator('#t27HistoryPrev:enabled').waitFor();
 assert.equal(await page.locator('#t27History tbody tr').count(),1);
 await page.click('#t27HistoryPrev');
 await page.click('[data-admin-tab=atletas]');
 const form=page.locator('#t27ManageAthlete');
 for(const mode of ['', 'link',fakeId.slice(0,-1)+'2']){
  await page.selectOption('#t27ManageSelect',mode);
  if(!mode||mode==='link')await form.locator('[name=email]').fill('alta@example.test');
  else{
   assert.equal(await form.locator('[name=role]').inputValue(),'admin');
   page.once('dialog',d=>d.accept());
   await Promise.all([page.waitForResponse(r=>r.url().endsWith('ttrail-admin-athletes')),page.click('#t27Invite')]);
  }
  if(mode)await form.locator('[name=role]').selectOption('coach');
  await form.locator('[name=display_name]').fill('Prueba');
  await form.locator('[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('#t27ManageAthlete [name=display_name]').value==='');
 }
 await page.click('[data-admin-tab=hist]');
 await page.locator('[data-admin-section=hist]').getByRole('button',{name:'Histórico de 2026'}).click();
 assert.ok(await page.isVisible('#liga'));
 await page.click('#liga .light');
 await page.setViewportSize({width:390,height:850});
 const calendar=page.locator('#t27Challenges');
 assert.equal((await calendar.innerText()).split('Validación:').length,2);
 assert.doesNotMatch(await calendar.innerText(),/Validación mediante/);
 assert.ok(await calendar.locator('div').first().evaluate(e=>e.scrollWidth<=e.clientWidth));
 await page.setViewportSize({width:1280,height:900});
 await page.evaluate(()=>go('inicio'));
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
   const headerHeight=await page.locator('header').evaluate(e=>e.offsetHeight);
   await page.reload();
   assert.equal(await page.locator('header').evaluate(e=>e.offsetHeight),headerHeight);
   await page.locator('#ttrailEmail').fill(user.email);
   await page.locator('#ttrailSendOtp').click();
   await page.locator('#ttrailOtp').fill('123456');
   await page.locator('#ttrailVerifyOtp').click();
   await page.waitForFunction(()=>document.getElementById('homeRetosPoints').textContent==='64');
   assert.equal(await page.locator('#homeBonus').innerText(),'0');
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
   assert.equal(await page.locator('header').evaluate(e=>e.offsetHeight),headerHeight);
   if(role==='admin')await testImport(page);
   assert.equal(await page.locator('#t27RankSize').count(),0);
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
