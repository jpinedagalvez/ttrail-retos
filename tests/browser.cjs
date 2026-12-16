const { chromium }=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const page=await browser.newPage(); const errors=[];page.on('requestfailed',r=>console.log('Request failure:',r.url(),r.failure().errorText));page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',route=>route.fulfill({path:process.env.TTRAIL_XLSX_PATH||'/tmp/ttrail-xlsx.full.min.js',contentType:'application/javascript'}));
 await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/dist/umd/supabase.min.js',route=>route.fulfill({path:process.env.TTRAIL_SUPABASE_PATH||'/workspace/.ttrail-tools/supabase.min.js',contentType:'application/javascript'}));
 await page.goto('http://127.0.0.1:8000');
 console.log('XLSX:',await page.evaluate(()=>typeof XLSX));
 assert.equal(await page.title(),'TTRAIL · Ligas y Retos');
 const data=await page.evaluate(()=>({C,R,challenges,results,ath}));
 assert.equal(data.results.filter(r=>r.challenge==='ago').length,13);
 assert.equal(data.results.filter(r=>r.challenge==='oct').length,8);
 assert.equal(data.results.filter(r=>r.challenge==='sep').length,8);
 assert.equal(data.results.length,58);
 const november=data.results.filter(row=>row.challenge==='nov');
 assert.equal(november.length,9);
 assert.deepEqual(november.map(row=>row.mark),['18:05','20:02','20:37','20:58','22:15','22:51','23:02','23:55','26:48']);
 assert.ok(data.ath.some(a=>a.name==='Diana'));assert.ok(data.ath.some(a=>a.name==='Diana A.S.'));
 assert.equal(data.ath.filter(a=>a.name==='Maxi Roccia').length,1);
 for(const [month,sex,count,winner] of [['sep','H',4,'Gorka Santamaría'],['sep','M',4,'Laura Porta'],['ago','H',9,'Gorka Santamaría'],['ago','M',4,'Laura Porta'],['oct','H',3,'Guaje'],['oct','M',5,'Eider']]){
  await page.evaluate(({month,sex})=>{pick(month);fSex.value=sex;ranking()},{month,sex});
  assert.equal(await page.locator('#rankBody tr').count(),count);
  assert.equal(await page.locator('#rankBody tr').first().locator('button').innerText(),winner);
 }
 await page.evaluate(()=>{fSex.value='all';pick('dic')});assert.match(await page.locator('#rankBody').innerText(),/No hay resultados/);
 // Exercise every challenge link, navigation destination and athlete profile.
 await page.evaluate(()=>{for(const c of challenges)pick(c.id);for(const id of ['inicio','retos','clas','liga','stats','atletas','adminp'])go(id);for(const a of ath)openAthlete(a.name)});
 await page.evaluate(()=>{go('liga')});
 const league=await page.locator('#league tr').allTextContents();assert.equal(league.length,data.ath.length);
 await page.evaluate(()=>openAthlete('Jon Pineda'));assert.match(await page.locator('#profileContent').innerText(),/Octubre/);
 // Existing browsers retain local registrations and edits; seed migration repeats safely.
 await page.evaluate(()=>{let old=R.filter(r=>r.challenge!=='oct');old[0].mark='20:00';localStorage.setItem('ttR',JSON.stringify(old));localStorage.setItem('ttC',JSON.stringify(C.filter(c=>c.id!=='oct')));localStorage.setItem('ttA',JSON.stringify([...ath.filter(a=>old.some(r=>r.name===a.name)),{name:'Atleta local',sex:'M',size:'S',state:'Activo'}]));localStorage.removeItem('ttSeedVersion')});
 await page.reload();assert.equal(await page.evaluate(()=>results.length),58);assert.equal(await page.evaluate(()=>results[0].mark),'20:00');assert.ok(await page.evaluate(()=>ath.some(a=>a.name==='Atleta local')));await page.reload();assert.equal(await page.evaluate(()=>results.length),58);
 await page.locator('header nav').getByRole('button',{name:'Retos',exact:true}).click();
 assert.equal(await page.locator('#retos').isVisible(),true);
 await page.getByRole('button',{name:'Histórico de 2026',exact:true}).click();
 assert.equal(await page.locator('#liga').isVisible(),true);
 for(const id of ['tcNav','adminNavBtn'])assert.equal(await page.locator('#'+id).isVisible(),false);
 await page.evaluate(()=>go('tcenter'));assert.equal(await page.locator('#inicio').isVisible(),true);
 await page.evaluate(()=>go('adminp'));assert.equal(await page.locator('#inicio').isVisible(),true);
 await page.evaluate(()=>{ttrailOtpWrap.hidden=false;ttrailOtp.value='12345';ttrailVerifyOtp.click()});
 assert.match(await page.locator('#ttrailAuthStatus').innerText(),/código numérico completo/);
 await page.setViewportSize({width:390,height:900});
 await page.locator('header .menu').click();
 await page.locator('.mnav').getByText('Mi perfil',{exact:true}).click();
 assert.equal(await page.locator('#perfilusuario').isVisible(),true);
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:900});
  await page.evaluate(()=>go('retos'));
  const entry=page.locator('#retos').getByRole('button',{name:'Histórico de 2026'});
  assert.ok(await entry.evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
  await entry.click();
  assert.equal(await page.locator('#league tr').count(),data.ath.length);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('#liga .dark');
  await page.locator('#retosGrid .card').filter({hasText:'Noviembre'}).getByRole('button').click();
  assert.equal(await page.inputValue('#fReto'),'nov');
  assert.equal(await page.locator('#rankBody tr').count(),9);
  await page.click('#clas .season-head button');
  await page.click('#meses2026 .season-head button');
  await page.click('#liga .light');
  assert.ok(await page.isVisible('#retos'));
  await page.evaluate(()=>go('inicio'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 assert.deepEqual(errors,[]);console.log('PASS: historical data, rankings, migration, public navigation, access guards, OTP format and responsive layout');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
