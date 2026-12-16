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
   const exp = Math.floor((await page.evaluate(()=>Date.now()))/1000)+3600;
   const access_token = [encode({alg:'HS256',typ:'JWT'}),encode({sub:fakeId,exp,aud:'authenticated'}),'fixture'].join('.');
   json = { access_token, refresh_token:'fixture-refresh', token_type:'bearer', expires_in:3600, expires_at:exp, user };
  } else if (pathname === '/auth/v1/user') {
   json = user;
  } else if(pathname==='/rest/v1/rpc/ttrail_my_season_2027'){
   assert.deepEqual(request.postDataJSON(),{});
   const empty=role==='coach';
   json={name:'Atleta sintético',sex:'H',rank:empty?null:4,points:empty?0:24,best:empty?0:2,
    podiums:empty?0:2,current_month:5,streak:empty?0:2,next_gap:empty?null:2,podium_gap:empty?null:2,
    breakdown:empty?[0,0,0,0]:[20,4,0,0],published:empty?0:5,
    history:empty?[]:[1,2,4,5].map((month,i)=>({month,title:'Reto '+month,metric:i?'Distancia':'Tiempo',
     mark:i?1500:85,category_rank:[2,3,4,4][i],gained:[8,6,5,5][i],total:[8,14,19,24][i]}))};
  } else if(pathname==='/rest/v1/rpc/ttrail_admin_dashboard_2027'){
   assert.equal(role,'admin');
   json={as_of:'2027-02-05T13:12:00Z',profiles:22,recent:4,unused:324,requests:1,participants:12,approved:20,
    months:Array.from({length:12},(_,i)=>({month:i+1,state:i<2?'live':'scheduled',participants:[8,12][i]||0,
     newcomers:[8,4][i]||0,pending:i===0?2:0,rejected:0,corrections:i===1?3:0}))};
  } else if(pathname==='/rest/v1/rpc/ttrail_admin_census'){
   assert.equal(role,'admin');
   const {p_emails,p_confirm}=request.postDataJSON();
   assert.deepEqual(p_emails,['demo@example.test']);
   json=p_emails.map(email=>({email,state:p_confirm?'added':'new'}));
  } else if(pathname==='/rest/v1/rpc/ttrail_admin_requests'){
   assert.equal(role,'admin');
   json=calls.includes('/rest/v1/rpc/ttrail_admin_decide')?[]:[{id:fakeId,email:'demo@example.test',display_name:'Demo',sex:'M',requested_at:'2026-12-01'}];
  } else if(pathname==='/rest/v1/rpc/ttrail_admin_decide'){
   assert.equal(role,'admin');
   assert.deepEqual(request.postDataJSON(),{p_id:fakeId,p_approve:false});
   json=true;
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
 await page.locator('.dashKpi').first().waitFor();
 assert.deepEqual(await page.locator('.dashKpi strong').allTextContents(),['22','324','12','20']);
 await page.click('#dashTrend summary');
 assert.equal(await page.locator('.dashMonth').count(),12);
 assert.equal(await page.locator('#dashTrend tbody tr').count(),2);
 for(const width of [1280,390,320]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Ancho de administración '+width);
  if(process.env.TTRAIL_PREVIEW)await page.screenshot({path:'/tmp/board-'+width+'.png'});
 }
 await page.setViewportSize({width:1280,height:900});
 await page.click('#dashboardRefresh');
 await page.locator('#dashboardRefresh:enabled').waitFor();
 assert.ok(await page.isVisible('.dashChart'));
 await page.click('#dashTrend summary');
 await page.click('[data-jump=atletas]');
 assert.ok(await page.isVisible('#requestsRefresh'));
 await page.click('[data-jump=tc]');
 assert.ok(await page.isVisible('#t27Reviews'));
 await page.click('[data-jump=retos]');
 await page.locator('#t27HistoryNext:enabled').waitFor();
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
 await page.locator('#joinRequests').getByText(/demo@example/).waitFor();
 page.once('dialog',d=>d.accept());
 await page.locator('#joinRequests').getByText('Rechazar').click();
 await page.getByText('Sin solicitudes pendientes.').waitFor();
 await page.click('#censusBox summary');
 await page.setViewportSize({width:390,height:900});
 const census=async text=>{
  await page.setInputFiles('#censusFile',{name:'club.csv',mimeType:'text/csv',buffer:Buffer.from(text)});
  await page.click('#censusPreview');
 };
 await census('email\nDemo@example.test\ndemo@example.test');
 await page.getByText(/Fila 3 duplicada/).waitFor();
 assert.ok(await page.isDisabled('#censusConfirm'));
 await census('email\ncorreo-invalido');
 await page.getByText(/Fila 2 con correo inválido/).waitFor();
 await census('nombre;email\nDemo;DEMO@example.test');
 await page.locator('#censusList li').waitFor();
 const buffer=Buffer.from(await page.evaluate(()=>{
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['email'],['demo@example.test']]),'Censo');
  return Array.from(new Uint8Array(XLSX.write(book,{type:'array',bookType:'xlsx'})));
 }));
 await page.setInputFiles('#censusFile',{name:'club.xlsx',mimeType:'application/octet-stream',buffer});
 assert.ok(await page.isDisabled('#censusConfirm'));
 await page.click('#censusPreview');
 await page.locator('#censusList li').waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 page.once('dialog',d=>d.accept());
 await page.click('#censusConfirm');
 await page.getByText(/Correos autorizados: 1/).waitFor();
 await page.setViewportSize({width:1280,height:900});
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
  for(const approval of ['pending','active']){
   const page=await browser.newPage({viewport:{width:390,height:880}});
   page.setDefaultTimeout(6000);
   await serveFixtures(page,'athlete',false);
   let joined=false;
   await page.route(backend+'/rest/v1/ttrail_athletes*',r=>joined&&approval==='active'?r.fallback():r.fulfill({json:[]}));
   await page.route(backend+'/rest/v1/rpc/ttrail_enrol',r=>{
    const args=r.request().postDataJSON();
    if(args.p_name){
     assert.deepEqual(args,{p_name:'Demo',p_sex:'M'});
     joined=true;
    }
    return r.fulfill({json:joined?approval:'form'});
   });
   await page.goto(origin);
   await page.check('#newAccount');
   await page.fill('#ttrailEmail',user.email);
   const request=page.waitForRequest(r=>r.url().includes('/auth/v1/otp'));
   await page.click('#ttrailSendOtp');
   assert.equal((await request).postDataJSON().create_user,true);
   await page.fill('#ttrailOtp','123456');
   await page.click('#ttrailVerifyOtp');
   await page.fill('#joinForm [name=display_name]','Demo');
   await page.selectOption('#joinForm [name=sex]','M');
   await page.click('#joinForm button');
   if(approval==='pending'){
    await page.getByText(/pendiente de revisión por el club/).waitFor();
    assert.ok(await page.isHidden('#adminNavBtn'));
    assert.ok(await page.isHidden('#t27Athlete'));
   }else await page.locator('#homeCurrentReto').waitFor();
   await page.close();
  }
  for(const [role,started] of [['athlete',false],['athlete',true],['admin',false]]){
   const page=await browser.newPage({viewport:{width:1280,height:900}});
   page.setDefaultTimeout(7000);
   await page.clock.setFixedTime(new Date(started?'2026-12-31T23:00:00Z':'2026-12-31T22:59:59Z'));
   await serveFixtures(page,role,false);
   const challenges=[1,2].map(month=>({id:'m'+month,month,season:2027,metric:'Tiempo',
    title:month===1?'Reto enero':'Futuro privado',description:'Texto del mes '+month,
    published_at:month===1?'2026-12-31T23:00:00Z':'2027-01-31T23:00:00Z'}));
   await page.route(backend+'/rest/v1/ttrail_challenges*',r=>r.fulfill({json:challenges}));
   await page.route(backend+'/rest/v1/rpc/ttrail_retos_annual',r=>r.fulfill({json:[]}));
   await page.goto(origin);
   await page.fill('#ttrailEmail',user.email);
   await page.click('#ttrailSendOtp');
   await page.fill('#ttrailOtp','123456');
   await page.click('#ttrailVerifyOtp');
   await page.waitForFunction(()=>document.getElementById('homeRetosPoints').textContent==='0');
   assert.match(await page.innerText('#homeCurrentReto'),started?/Reto enero/:/1 de enero/);
   await page.click('#homeCurrentReto button');
   assert.equal(await page.locator('.month27').count(),12);
   assert.equal(await page.locator('.month27.live').count(),Number(started));
   assert.equal(await page.isVisible('#t27RankChallenge'),started);
   assert.equal(await page.locator('#t27RankChallenge option').count(),Number(started));
   assert.equal(await page.isVisible('#participation27'),false);
   assert.doesNotMatch(await page.innerText('#retos'),/Sin registros/);
   if(role==='athlete')assert.doesNotMatch(await page.innerHTML('#retos'),/Futuro privado|Texto del mes 2/);
   else assert.equal(await page.locator('.month27.planned').count(),2);
   for(const width of [1280,390,320]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Ancho '+width);
    if(process.env.TTRAIL_PREVIEW&&role==='athlete')await page.screenshot({path:'/tmp/calendar-'+started+'-'+width+'.png'});
   }
   await page.close();
  }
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
   await page.locator('header nav').getByRole('button',{name:'Mi perfil',exact:true}).click();
   await page.locator('#personalSeason .season15').waitFor();
   const panel=page.locator('#personalSeason');
   if(role==='coach'){
    assert.match(await panel.innerText(),/0 de 12/);
    assert.equal(await panel.locator('.seasonChart').count(),0);
   }else{
    assert.match(await panel.innerText(),/33 %/);
    assert.match(await panel.innerText(),/1 mes más/);
    assert.match(await panel.innerText(),/01:25/);
    assert.match(await panel.innerText(),/1500 m/);
    assert.match(await panel.innerText(),/2 puntos de igualar el podio/);
    assert.equal(await panel.locator('li').count(),4);
    assert.deepEqual((await panel.locator('.seasonMonth b').allTextContents()).slice(0,6),['8','14','14','19','24','—']);
   }
   for(const width of [1280,390,320]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Ancho de perfil '+width);
    if(process.env.TTRAIL_PREVIEW&&role==='athlete'&&!enrolled)await page.screenshot({path:'/tmp/profile-'+width+'.png',fullPage:true});
   }
   await page.setViewportSize({width:1280,height:900});
   await page.locator('header nav').getByRole('button',{name:'Inicio',exact:true}).click();
   if(role==='admin')await testImport(page);
   else assert.ok(!calls.includes('/rest/v1/rpc/ttrail_admin_dashboard_2027'));
   assert.equal(await page.locator('#t27RankSize').count(),0);
   await page.locator('#ttrailSignOut').click();
   await page.locator('#ttrailEmail').waitFor();
   assert.equal(await page.locator('#ttrailEmail').inputValue(),'');
   assert.equal(await page.locator('#ttrailEmailShown').textContent(),'');
   await page.waitForFunction(()=>!document.querySelector('#dashboardData').childElementCount);
   await page.waitForFunction(()=>!document.querySelector('#personalSeason').childElementCount);
   assert.equal(await page.locator('#homeRetosPoints').innerText(),'—');
   assert.equal(await page.locator('#adminNavBtn').isVisible(),false);
   assert.equal(await page.locator('#tcNav').isVisible(),false);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log('PASS: OTP simulado, dashboard, atleta inscrito y no inscrito, entrenador, administrador y cierre de sesión');
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
