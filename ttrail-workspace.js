(function(){
'use strict';
const root=document.getElementById('ttrail2027Workspace');
if(!root)return;
const sb=window.ttrailDb;
if(!sb){root.textContent='No se ha podido iniciar el módulo de gestión.';return;}
const el=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state={user:null,profile:null,athletes:[],challenges:[],events:[]};
const msg=(s,bad=false)=>{el('t27Status').textContent=s;el('t27Status').style.color=bad?'#b42318':''};
const months=['','Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const kindNames={TTR:'Clase T-TRAIL',TR:'Clase T-Run',TRK:'Track semanal',ST:'Salida técnica',AE:'Animación',IBKT:'Iberika Trail',OP:'Objetivo principal'};
function table(rows,headers){if(!rows.length)return '<p class="muted">Sin registros.</p>';return '<div style="overflow:auto"><table style="width:100%;border-collapse:collapse"><thead><tr>'+headers.map(h=>'<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'}
const cell=x=>'<td style="padding:8px;border-bottom:1px solid #eee">'+esc(x)+'</td>';
async function load(){
 const {data:{user}}=await sb.auth.getUser();state.user=user;
 if(!user){root.hidden=true;state.profile=null;state.athletes=[];state.challenges=[];state.events=[];for(const id of ['t27Athletes','t27AthleteIds','t27Reviews','t27Own','t27Ranking','t27Participation','t27AnnualRetos','t27AthleteSelect','t27ManageSelect'])el(id).replaceChildren();resetImport();return;}
 const {data:profile}=await sb.from('ttrail_athletes').select('id,role,tcenter_enabled').eq('id',user.id).maybeSingle();
 state.profile=profile;root.hidden=false;
 el('t27Admin').hidden=profile?.role!=='admin';
 el('t27CoachAttendance').hidden=!['admin','coach'].includes(profile?.role);
 el('t27Athlete').hidden=!profile;
 el('t27EventSubmit').hidden=!profile?.tcenter_enabled;
 await loadAthletes();
 await Promise.all([loadChallenges(),loadEvents()]);
 await loadOwn();
 if(profile?.role==='admin')await loadReviews();
}
async function loadAthletes(){
 const {data,error}=await sb.from('ttrail_athletes').select('id,display_name,sex,season_size,tcenter_enabled,role').order('display_name');
 if(error)return msg(error.message,true);
 state.athletes=data||[];
 el('t27Athletes').innerHTML=state.profile?.role!=='admin'?'':table(state.athletes.map(a=>'<tr>'+cell(a.display_name)+cell(a.sex||'—')+cell(a.season_size||'—')+cell(a.tcenter_enabled?'Sí':'No')+cell(a.role)+'</tr>'),['Atleta','Sexo','Talla','T-Center','Rol']);
 const options=state.athletes.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.display_name)+'</option>').join('');
 el('t27AthleteSelect').innerHTML=['admin','coach'].includes(state.profile?.role)?state.athletes.filter(a=>a.tcenter_enabled).map(a=>'<option value="'+esc(a.id)+'">'+esc(a.display_name)+'</option>').join(''):'';
 if(state.profile?.role==='admin'){el('t27ManageSelect').innerHTML='<option value="">Nuevo atleta</option>'+options;el('t27AthleteIds').innerHTML=table(state.athletes.map(a=>'<tr>'+cell(a.display_name)+cell(a.id)+'</tr>'),['Atleta','Identificador CSV']);}
}
async function loadChallenges(){
 const {data,error}=await sb.from('ttrail_challenges').select('id,title,description,season,month,metric,published_at').eq('season',2027).order('month');
 if(error)return msg(error.message,true);
 state.challenges=data||[];resetImport();
 el('t27ImportChallenge').innerHTML=state.challenges.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.title)+'</option>').join('');
 el('t27ChallengeSelect').innerHTML=state.challenges.filter(c=>new Date(c.published_at)<=new Date()).map(c=>'<option value="'+esc(c.id)+'">'+esc(months[c.month]+' · '+c.title)+'</option>').join('');
 el('t27Challenges').innerHTML=table(state.challenges.map(c=>'<tr>'+cell(months[c.month])+cell(c.title)+cell(c.metric)+cell(new Date(c.published_at)>new Date()?'Programado':'Publicado')+'</tr>'),['Mes','Reto','Métrica','Publicación']);
 await Promise.all([loadChallengeRanking(),loadParticipation()]);
}
async function loadEvents(){
 const {data,error}=await sb.from('ttrail_events').select('id,event_date,title,kind,official').gte('event_date','2027-01-01').lte('event_date','2027-12-31').order('event_date');
 if(error)return msg(error.message,true);
 state.events=data||[];
 el('t27Events').innerHTML=table(state.events.map(e=>'<tr>'+cell(e.event_date)+cell(e.title)+cell(kindNames[e.kind]||e.kind)+cell(e.official?'Oficial':'Borrador')+'</tr>'),['Fecha','Evento','Tipo','Estado']);
 el('t27EventSelect').innerHTML=state.events.filter(e=>e.official).map(e=>'<option value="'+esc(e.id)+'">'+esc(e.event_date+' · '+e.title)+'</option>').join('');
}
async function loadOwn(){
 if(!state.user)return;
 const [tc,ch]=await Promise.all([sb.from('ttrail_tc_entries').select('activity_date,kind,status').eq('athlete_id',state.user.id).order('activity_date',{ascending:false}).limit(20),sb.from('ttrail_challenge_entries').select('mark,status,challenge_id').eq('athlete_id',state.user.id).limit(30)]);
 if(tc.error||ch.error)return msg((tc.error||ch.error).message,true);
 const names=new Map(state.challenges.map(c=>[c.id,c.title]));
 el('t27Own').innerHTML=table([...(tc.data||[]).map(e=>'<tr>'+cell(e.activity_date)+cell(kindNames[e.kind]||e.kind)+cell(({pending:'Pendiente',approved:'Aprobado',rejected:'Rechazado'})[e.status]||e.status)+'</tr>'),...(ch.data||[]).map(e=>'<tr>'+cell(names.get(e.challenge_id)||'Reto')+cell(e.mark)+cell(({pending:'Pendiente',approved:'Aprobado',rejected:'Rechazado'})[e.status]||e.status)+'</tr>')],['Fecha / reto','Actividad / marca','Estado']);
}
async function loadReviews(){
 const [tc,ch]=await Promise.all([sb.from('ttrail_tc_entries').select('id,athlete_id,activity_date,kind,status,evidence_url,distance_km,elevation_m').eq('status','pending').order('created_at').limit(100),sb.from('ttrail_challenge_entries').select('id,athlete_id,challenge_id,mark,evidence_url').eq('status','pending').order('created_at').limit(100)]);
 if(tc.error||ch.error)return msg((tc.error||ch.error).message,true);
 const names=new Map(state.athletes.map(a=>[a.id,a.display_name]));
 const challenges=new Map(state.challenges.map(c=>[c.id,c.title]));
 const rows=[...(tc.data||[]).map(e=>({table:'ttrail_tc_entries',...e,detail:e.activity_date+' · '+(kindNames[e.kind]||e.kind)+(e.distance_km!=null?' · '+e.distance_km+' km':'')+(e.elevation_m!=null?' · +'+e.elevation_m+' m':'')})),...(ch.data||[]).map(e=>({table:'ttrail_challenge_entries',...e,detail:(challenges.get(e.challenge_id)||'Reto')+' · '+e.mark}))];
 const target=el('t27Reviews');target.replaceChildren();
 if(!rows.length){target.textContent='No hay registros pendientes.';return;}
 for(const r of rows){
  const div=document.createElement('div');div.style='padding:12px 0;border-bottom:1px solid #ddd';
  const span=document.createElement('span');span.textContent=(names.get(r.athlete_id)||'Atleta')+' · '+r.detail+' ';div.append(span);
  if(r.evidence_url&&/^https:\/\//i.test(r.evidence_url)){const a=document.createElement('a');a.href=r.evidence_url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Evidencia';div.append(a);}
  window.ttrailEvidenceButton(div,r.evidence_url);
  for(const [title,status] of [['Aprobar','approved'],['Rechazar','rejected']]){
   const btn=document.createElement('button');btn.textContent=title;btn.className='btn '+(status==='approved'?'red':'light');btn.style.margin='4px';
   btn.onclick=async()=>{btn.disabled=true;const {data,error}=await sb.from(r.table).update({status,reviewed_by:state.user.id,reviewed_at:new Date().toISOString()}).eq('id',r.id).eq('status','pending').select('id');if(error||!data?.length){msg(error?.message||'No se ha actualizado el registro.',true);btn.disabled=false;return;}msg('Registro '+(status==='approved'?'aprobado':'rechazado'));await Promise.all([loadReviews(),loadChallengeRanking(),loadParticipation(),loadOwn(),window.ttrailRefreshScores?.()]);};
   div.append(btn);
  }
  target.append(div);
 }
}
async function loadChallengeRanking(){
 const challengeId=el('t27RankChallenge').value||state.challenges.find(c=>new Date(c.published_at)<=new Date())?.id;
 const available=state.challenges.filter(c=>new Date(c.published_at)<=new Date()||state.profile?.role==='admin');
 el('t27RankChallenge').innerHTML=available.map(c=>'<option value="'+esc(c.id)+'" '+(c.id===challengeId?'selected':'')+'>'+esc(c.title)+'</option>').join('');
 const chosen=el('t27RankChallenge').value;
 if(!chosen){el('t27Ranking').textContent='Todavía no hay retos publicados.';return;}
 const {data,error}=await sb.from('ttrail_challenge_entries').select('athlete_id,mark,status').eq('challenge_id',chosen).eq('status','approved');
 if(error)return msg(error.message,true);
 const c=state.challenges.find(x=>x.id===chosen),desc=/vam|desnivel|distancia/i.test(c?.metric||'');
 const names=new Map(state.athletes.map(a=>[a.id,a]));
 const rows=(data||[]).map(e=>({...e,a:names.get(e.athlete_id)})).filter(e=>e.a);
 const size=el('t27RankSize').value,sex=el('t27RankSex').value;
 rows.sort((a,b)=>desc?b.mark-a.mark:a.mark-b.mark);
 const filtered=rows.filter(e=>(size==='all'||e.a.season_size===size)&&(sex==='all'||e.a.sex===sex)&&e.a.sex&&e.a.season_size);
 el('t27Ranking').innerHTML=table(filtered.map(e=>{const group=filtered.filter(x=>x.a.sex===e.a.sex&&x.a.season_size===e.a.season_size);return '<tr>'+cell(group.findIndex(x=>Number(x.mark)===Number(e.mark))+1)+cell(e.a.display_name)+cell(e.a.sex==='H'?'Masculino':'Femenino')+cell(e.a.season_size)+cell(e.mark)+'</tr>'}),['Puesto en categoría','Atleta','Sexo','Talla','Marca']);
}
function seasonScores(athletes,challenges,entries){
 const profiles=new Map(athletes.map(a=>[a.id,a])),catalog=new Map(challenges.map(c=>[c.id,c])),groups=new Map(),scores=new Map();
 for(const e of entries){const a=profiles.get(e.athlete_id),c=catalog.get(e.challenge_id);if(!a||!c)continue;
 if(!scores.has(a.id))scores.set(a.id,{a,months:new Set(),podium:0});
 scores.get(a.id).months.add(c.month);
 if(!a.sex||!a.season_size)continue;
 const key=c.id+'|'+a.sex+'|'+a.season_size;
 if(!groups.has(key))groups.set(key,{c,rows:[]});groups.get(key).rows.push(e);
 }
 for(const {c,rows} of groups.values()){
 const desc=/vam|desnivel|distancia/i.test(c.metric);
 rows.sort((a,b)=>desc?Number(b.mark)-Number(a.mark):Number(a.mark)-Number(b.mark));
 for(const e of rows){const pos=rows.findIndex(x=>Number(x.mark)===Number(e.mark));scores.get(e.athlete_id).podium+=[5,3,1][pos]||0;}
 }
 return [...scores.values()].map(x=>{let best=0,run=0,last=-2,blocks=0;for(const m of [...x.months].sort((a,b)=>a-b)){run=m===last+1?run+1:1;if(run%3===0)blocks++;best=Math.max(best,run);last=m;}
 const count=x.months.size,bonus=blocks*2,points=count*5+x.podium+bonus;
 return {...x,count,best,bonus,points,medal:count>=12?'Oro':count>=9?'Plata':count>=6?'Bronce':'—'};
 }).sort((a,b)=>b.points-a.points||a.a.display_name.localeCompare(b.a.display_name));
}
async function loadParticipation(){
 const published=state.challenges.filter(c=>new Date(c.published_at)<=new Date()),ids=published.map(c=>c.id);
 if(!ids.length){el('t27Participation').textContent='Todavía no hay retos publicados.';el('t27AnnualRetos').textContent='Sin resultados.';for(const id of ['homeChallenges','homeRetosPoints','homeStreak'])el(id).textContent='0';for(const id of ['homeChallengeRank','homeMedal'])el(id).textContent='—';return;}
 const entries=[];
 for(let offset=0;;offset+=500){
 const {data,error}=await sb.from('ttrail_challenge_entries').select('id,athlete_id,challenge_id,mark').eq('status','approved').in('challenge_id',ids).order('id').range(offset,offset+499);
 if(error){el('t27Participation').textContent='No se pudo consultar la participación.';el('t27AnnualRetos').textContent='No se pudo calcular la liga.';return;}
 entries.push(...(data||[]));if((data||[]).length<500)break;
 }
 const list=seasonScores(state.athletes,published,entries);
 el('t27Participation').innerHTML=table([...list].sort((a,b)=>b.count-a.count||b.best-a.best).map(x=>'<tr>'+cell(x.a.display_name)+cell(x.count)+cell(x.best)+cell(x.medal)+'</tr>'),['Atleta','Meses con resultado','Mejor racha','Reconocimiento']);
 const eligible=list.filter(x=>x.a.sex&&x.a.season_size);
 el('t27AnnualRetos').innerHTML=table(eligible.map(x=>{const group=eligible.filter(y=>y.a.sex===x.a.sex&&y.a.season_size===x.a.season_size);return '<tr>'+cell(group.findIndex(y=>y.points===x.points)+1)+cell(x.a.display_name)+cell(x.a.sex)+cell(x.a.season_size)+cell(x.count*5)+cell(x.podium)+cell(x.bonus)+cell(x.points)+'</tr>'}),['Puesto categoría','Atleta','Sexo','Talla','Participación','Podios','Constancia','Total']);
 const own=list.find(x=>x.a.id===state.user?.id);el('homeChallenges').textContent=own?.count||0;el('homeRetosPoints').textContent=own?.points||0;el('homeStreak').textContent=(own?.best||0)+' meses';el('homeMedal').textContent=own?.medal||'—';const category=eligible.filter(x=>x.a.sex===own?.a.sex&&x.a.season_size===own?.a.season_size);el('homeChallengeRank').textContent=own&&category.includes(own)?'#'+(category.findIndex(x=>x.points===own.points)+1):'—';
}
async function submit(form,tableName,payload,after){
 const btn=form.querySelector('button[type=submit]');btn.disabled=true;
 try{const file=form.elements.namedItem('evidence_file')?.files[0];if(file&&payload.evidence_url)throw Error('Adjunta un archivo o un enlace, no ambos.');if(file)payload.evidence_url=await window.ttrailUploadEvidence(file,state.user.id);
 const {error}=await sb.from(tableName).insert(payload);if(error)throw error;
 form.reset();msg('Guardado correctamente.');if(after)await after();
 }catch(e){msg(e.message,true)}finally{btn.disabled=false;}
}
el('t27NewAthlete').onsubmit=async ev=>{
 ev.preventDefault();const f=ev.target, email=f.elements.namedItem('email').value.trim().toLowerCase();
 const {data,error}=await sb.rpc('ttrail_admin_register_existing_user',{p_email:email,p_name:f.elements.namedItem('display_name').value.trim(),p_sex:f.elements.namedItem('sex').value,p_size:f.elements.namedItem('season_size').value,p_tcenter:f.elements.namedItem('tcenter_enabled').checked,p_role:f.elements.namedItem('role').value});
 if(error)return msg(error.message,true);
 msg(data?'Atleta actualizado.':'No se encontró una cuenta de acceso para ese email. Primero debe existir en Supabase Auth.');
 if(data){f.reset();await loadAthletes();}
};
el('t27ManualAttendance').onsubmit=async ev=>{ev.preventDefault();const f=ev.target;await submit(f,'ttrail_tc_entries',{athlete_id:f.elements.namedItem('athlete_id').value,kind:f.elements.namedItem('kind').value,activity_date:f.elements.namedItem('activity_date').value,submitted_by:state.user.id},state.profile?.role==='admin'?loadReviews:null)};
el('t27NewChallenge').onsubmit=async ev=>{ev.preventDefault();const f=ev.target;const month=Number(f.elements.namedItem('month').value),published_at=new Date(Date.UTC(2027,month-1,1,month>=4&&month<=10?-2:-1,0)).toISOString();await submit(f,'ttrail_challenges',{season:2027,month,title:f.elements.namedItem('title').value.trim(),description:f.elements.namedItem('description').value.trim(),metric:f.elements.namedItem('metric').value,published_at},loadChallenges)};
el('t27NewEvent').onsubmit=async ev=>{ev.preventDefault();const f=ev.target;await submit(f,'ttrail_events',{event_date:f.elements.namedItem('event_date').value,title:f.elements.namedItem('title').value.trim(),kind:f.elements.namedItem('kind').value,official:f.elements.namedItem('official').checked},loadEvents)};
el('t27NewResult').onsubmit=async ev=>{ev.preventDefault();const f=ev.target;await submit(f,'ttrail_challenge_entries',{athlete_id:state.user.id,challenge_id:f.elements.namedItem('challenge_id').value,mark:Number(f.elements.namedItem('mark').value),evidence_url:f.elements.namedItem('evidence_url').value.trim()||null},loadOwn)};
el('t27NewEventEntry').onsubmit=async ev=>{ev.preventDefault();const f=ev.target;const e=state.events.find(x=>x.id===f.elements.namedItem('event_id').value);if(!e)return msg('Selecciona un evento oficial.',true);await submit(f,'ttrail_tc_entries',{athlete_id:state.user.id,event_id:e.id,activity_date:e.event_date,kind:e.kind,evidence_url:f.elements.namedItem('evidence_url').value.trim()||null},loadOwn)};
el('t27RankChallenge').onchange=loadChallengeRanking;el('t27RankSize').onchange=loadChallengeRanking;el('t27RankSex').onchange=loadChallengeRanking;
const manage=el('t27ManageAthlete'),field=n=>manage.elements.namedItem(n);
async function adminCall(body){const {data,error}=await sb.functions.invoke('ttrail-admin-athletes',{body});if(error){let detail;try{detail=await error.context?.json()}catch{}throw Error(detail?.error||error.message);}return data;}
el('t27ManageSelect').onchange=()=>{const a=state.athletes.find(a=>a.id===field('id').value);field('email').disabled=!!a;field('email').value='';field('display_name').value=a?.display_name||'';field('sex').value=a?.sex||'H';field('season_size').value=a?.season_size||'XS';field('tcenter_enabled').checked=!!a?.tcenter_enabled;};
manage.onsubmit=async e=>{e.preventDefault();const button=manage.querySelector('[type=submit]');button.disabled=true;try{const id=field('id').value;await adminCall({action:id?'edit':'create',id,email:field('email').value,display_name:field('display_name').value,sex:field('sex').value,season_size:field('season_size').value,tcenter_enabled:field('tcenter_enabled').checked});msg('Perfil guardado.');await loadAthletes();manage.reset();field('email').disabled=false;}catch(e){msg(e.message,true)}finally{button.disabled=false}};
el('t27Invite').onclick=async()=>{const id=field('id').value;if(!id)return msg('Selecciona un atleta registrado.',true);const a=state.athletes.find(a=>a.id===id);if(!confirm('¿Enviar código de acceso a '+a.display_name+'?'))return;el('t27Invite').disabled=true;try{const data=await adminCall({action:'invite',id});msg(data.message)}catch(e){msg(e.message,true)}finally{el('t27Invite').disabled=false}};
let importRows=null;
function resetImport(){importRows=null;el('t27CommitImport').disabled=true;el('t27ImportPreview').textContent='';}
el('t27ImportFile').onchange=resetImport;el('t27ImportChallenge').onchange=resetImport;
el('t27PreviewImport').onclick=async()=>{resetImport();try{const file=el('t27ImportFile').files[0],challenge=el('t27ImportChallenge').value;if(!file||!challenge)throw Error('Selecciona archivo y reto.');if(file.size>500000)throw Error('Archivo demasiado grande.');const lines=(await file.text()).replace(/^\uFEFF/,'').trim().split(/\r?\n/);if(lines.shift()?.trim()!=='athlete_id;mark')throw Error('Cabecera esperada: athlete_id;mark');if(!lines.length||lines.length>500)throw Error('Entre 1 y 500 filas.');const seen=new Set(),rows=[];for(let i=0;i<lines.length;i++){const parts=lines[i].split(';'),id=parts[0]?.trim(),raw=parts[1]?.trim(),mark=Number(raw?.replace(',','.'));if(parts.length!==2||!state.athletes.some(a=>a.id===id)||!raw||!Number.isFinite(mark)||mark<=0||seen.has(id))throw Error('Fila '+(i+2)+': atleta, marca o duplicado inválido.');seen.add(id);rows.push({athlete_id:id,challenge_id:challenge,mark})}importRows=rows;el('t27ImportPreview').innerHTML=table(rows.map(r=>'<tr>'+cell(state.athletes.find(a=>a.id===r.athlete_id).display_name)+cell(r.mark)+'</tr>'),['Atleta','Marca']);el('t27CommitImport').disabled=false;}catch(e){msg(e.message,true)}};
el('t27CommitImport').onclick=async()=>{if(!importRows||!confirm('¿Importar '+importRows.length+' marcas pendientes?'))return;el('t27CommitImport').disabled=true;const {data,error}=await sb.rpc('ttrail_admin_import_marks',{p_rows:importRows});if(error){msg(error.message,true);el('t27CommitImport').disabled=false;return;}msg(data+' marcas importadas.');resetImport();await loadReviews();};
window.ttrailWorkspaceRefresh=load;
sb.auth.onAuthStateChange(()=>setTimeout(load,0));load();
})();