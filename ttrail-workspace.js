(function(){
'use strict';
const root=document.getElementById('ttrail2027Workspace');
if(!root)return;
const sb=window.ttrailDb;
if(!sb){root.textContent='No se ha podido iniciar el módulo de gestión.';return;}
const el=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let loadVersion=0;
const state={user:null,profile:null,athletes:[],challenges:[],events:[]};
const msg=(text,bad=false)=>{
 const status=document.querySelector('.page.active [data-t27-status]');
 if(!status)return;
 status.textContent=text;
 status.style.color=bad?'#b42318':'';
};
const months=['','Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const kindNames={TTR:'Clase T-TRAIL',TR:'Clase T-Run',TRK:'Track semanal',ST:'Salida técnica',AE:'Animación',IBKT:'Iberika Trail',OP:'Objetivo principal'};
function table(rows,headers){if(!rows.length)return '<p class="muted">Sin registros.</p>';return '<div style="overflow:auto"><table style="width:100%;border-collapse:collapse"><thead><tr>'+headers.map(h=>'<th style="text-align:left;padding:8px;border-bottom:1px solid #ddd">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'}
const cell=x=>'<td style="padding:8px;border-bottom:1px solid #eee">'+esc(x)+'</td>';
let dashboardVersion=0;
const dashboard=el('dashboardData'),updated=el('dashboardStatus'),refreshDashboard=el('dashboardRefresh');
function clearDashboard(){
 dashboardVersion++;
 dashboard.replaceChildren();
 updated.textContent='';
 refreshDashboard.disabled=false;
}
async function loadDashboard(){
 if(state.profile?.role!=='admin'||!state.user||!root.classList.contains('active'))return;
 const version=++dashboardVersion;
 refreshDashboard.disabled=true;
 updated.textContent='Actualizando…';
 try{
  const {data:d,error}=await sb.rpc('ttrail_admin_dashboard_2027',{});
  if(version!==dashboardVersion)return;
  if(error||!Array.isArray(d?.months)||d.months.length!==12)throw Error();
  const live=d.months.filter(m=>m.state==='live');
  const sum=key=>live.reduce((total,m)=>total+m[key],0);
  const max=Math.max(1,...live.map(m=>m.participants));
  const kpi=(title,n,detail)=>'<div class="dashKpi"><span>'+title+'</span><strong>'+esc(n)+'</strong><small>'+esc(detail)+'</small></div>';
  const chart=d.months.map(m=>{
   const name=months[m.month],active=m.state==='live';
   const label=active?m.participants+' participantes':m.state==='missing'?'Sin configurar':'Programado';
   const height=active?Math.round(m.participants/max*100):0;
   return '<div class="dashMonth" title="'+name+' · '+esc(label)+'" aria-label="'+name+' · '+esc(label)+'">'+
    '<b>'+(active?esc(m.participants):m.state==='missing'?'?':'—')+'</b><div class="dashTrack"><div style="height:'+height+'%"></div></div><span>'+name.slice(0,3)+'</span></div>';
  }).join('');
  const pending=sum('pending');
  const countLabel=(n,one,many)=>esc(n)+' '+(n===1?one:many);
  const detail=live.length?table(live.map(m=>'<tr>'+[months[m.month],m.participants,m.newcomers,m.participants-m.newcomers,m.pending,m.rejected,m.corrections].map(cell).join('')+'</tr>'),
   ['Mes','Participantes','Primera vez','Repiten','Pendientes','Rechazadas','Correcciones']):'';
  dashboard.innerHTML='<div class="dashGrid">'+
   kpi('Perfiles registrados',d.profiles,d.recent+(d.recent===1?' alta':' altas')+' en 7 días · todos los roles')+
   kpi('Censo por activar',d.unused,'Correos sin perfil')+
   kpi('Participantes únicos',d.participants,'Con marca aprobada en 2027')+
   kpi('Marcas aprobadas',d.approved,live.length+' de 12 retos publicados')+
   '</div><div class="dashActions">'+
   '<button type="button" data-jump="atletas">'+countLabel(d.requests,'solicitud de alta pendiente','solicitudes de alta pendientes')+' →</button>'+
   '<button type="button" data-jump="tc">'+countLabel(pending,'marca pendiente','marcas pendientes')+' →</button>'+
   '<button type="button" data-jump="retos">'+countLabel(sum('corrections'),'corrección','correcciones')+' →</button>'+
   '<span>'+countLabel(sum('rejected'),'marca rechazada','marcas rechazadas')+'</span></div>'+
   '<details id="dashTrend"'+(el('dashTrend')?.open?' open':'')+'><summary>Participación mensual · 2027</summary>'+
   '<div class="dashChart">'+chart+'</div><p class="muted">'+(live.length?'Primera vez indica el primer resultado aprobado del atleta en la temporada.':'La evolución aparecerá al publicarse el primer reto.')+
   ' Un guion indica un reto programado.'+(d.months.some(m=>m.state==='missing')?' El signo ? indica un mes sin configurar.':'')+'</p>'+detail+'</details>';
  const captions=dashboard.querySelectorAll('#dashTrend th');
  for(const td of dashboard.querySelectorAll('#dashTrend td'))td.dataset.caption=captions[td.cellIndex].textContent;
  updated.textContent='Actualizado a las '+new Date(d.as_of).toLocaleTimeString('es-ES',{timeZone:'Europe/Madrid'})+' · Madrid';
 }catch{
  if(version===dashboardVersion){
   dashboard.replaceChildren();
   updated.textContent='No se pudo cargar el resumen. Pulsa Actualizar para reintentar.';
  }
 }finally{if(version===dashboardVersion)refreshDashboard.disabled=false;}
}
refreshDashboard.onclick=loadDashboard;
dashboard.onclick=e=>{
 const tab=e.target.closest('[data-jump]')?.dataset.jump;
 if(!tab)return;
 document.querySelector('[data-admin-tab="'+tab+'"]').click();
 if(tab==='retos')el('t27HistoryLoad').click();
 if(tab==='tc')loadReviews();
 const target=el({atletas:'requestsRefresh',tc:'t27Reviews',retos:'t27HistoryLoad'}[tab]);
 target.scrollIntoView({block:'center'});
};
window.ttrailDashboardRefresh=loadDashboard;
let profileRevision=0;
const seasonPanel=el('personalSeason');
function renderSeason(d){
 const history=d.history,done=history.length,last=history.at(-1),percent=Math.round(done*100/12);
 const previous=Math.max(0,d.current_month-1);
 const remaining=12-Math.min(12,Math.max(previous,last?.month||0));
 const needed=3-d.streak%3;
 const units=(n,one,many)=>n+' '+(n===1?one:many);
 const duration=n=>units(n,'mes','meses');
 const gap=n=>units(n,'punto','puntos');
 const next=done===12?'Temporada completa. Has sumado los 20 puntos del bonus anual.':
  needed>remaining?'Ya no quedan meses suficientes para otro bloque de tres.':
  'Completa '+duration(needed)+(needed===1?' más':' consecutivos más')+' para sumar 2 puntos de continuidad.';
 const position=!d.rank?'Tu primera marca aprobada te dará una posición en la liga.':
  d.rank>3&&d.podium_gap===d.next_gap?'A '+gap(d.podium_gap)+' de igualar el podio, tu siguiente posición.':
  [d.next_gap==null?'Lideras tu categoría.':'A '+gap(d.next_gap)+' de igualar la siguiente puntuación.',
   d.rank<=3?'Estás en el podio.':'A '+gap(d.podium_gap)+' de igualar el podio.'].join(' ');
 const stat=(label,value)=>'<div><span>'+label+'</span><b>'+esc(value)+'</b></div>';
 const title=d.sex==='H'?'Masculina':d.sex==='M'?'Femenina':'Sin categoría';
 const summary='<section class="season15"><div class="seasonTitle"><div><span>Liga 2027 · '+title+'</span><h3>'+esc(d.name)+'</h3></div>'+
  '<div class="seasonPoints"><b>'+esc(d.points)+'</b> puntos</div></div>'+
  '<div class="seasonStats">'+stat('Posición',d.rank?'#'+d.rank:'—')+stat('Podios',d.podiums)+stat('Racha actual',duration(d.streak))+stat('Mejor racha',duration(d.best))+'</div>'+
  '<div class="seasonProgress"><b>'+done+' de 12 retos completados</b><b>'+percent+' %</b></div>'+
  '<progress aria-label="Retos completados" value="'+done+'" max="12"></progress>'+
  '<div class="seasonParts">'+['Participación','Podios','Rachas','Bonus anual'].map((s,i)=>'<span>'+s+' <b>+'+esc(d.breakdown[i])+'</b></span>').join('')+'</div></section>';
 const goals='<div class="seasonGoals"><div><h4>Próximo bonus</h4><p>'+esc(next)+'</p></div>'+
  '<div><h4>Clasificación por categoría</h4><p>'+esc(position)+'</p></div></div>';
 if(!done){
  seasonPanel.innerHTML=summary+goals+'<p class="muted">'+(d.published?'Aquí verás tu evolución cuando se apruebe tu primera marca.':'La liga comienza el 1 de enero de 2027. Aquí verás tu evolución y tus marcas aprobadas.')+'</p>';
  return;
 }
 let total=0;
 const chart=months.slice(1).map((month,i)=>{
  const row=history.find(r=>r.month===i+1);
  if(row)total=row.total;
  const future=i>=d.published;
  const height=future?0:Math.round(100*total/Math.max(1,d.points));
  return '<div class="seasonMonth '+(row?'scored':'')+'" title="'+month+' · '+(future?'Sin publicar':total+' puntos')+'"><b>'+(future?'—':total)+'</b>'+
   '<div><i style="height:'+height+'%"></i></div>'+month.slice(0,3)+'</div>';
 }).join('');
 const rows=history.slice().reverse().map(r=>'<li><div><small>'+months[r.month]+'</small><b>'+esc(r.title)+'</b></div>'+
  '<div><small>Marca</small><b>'+esc(displayMark(null,r.mark,r.metric))+'</b></div>'+
  '<div><small>Puesto</small><b>#'+esc(r.category_rank)+'</b></div>'+
  '<div><small>Puntos</small><b>+'+esc(r.gained)+'</b></div></li>').join('');
 seasonPanel.innerHTML=summary+goals+'<section class="seasonRecord"><h3>Puntos acumulados</h3>'+
  '<div class="seasonChart">'+chart+'</div><p class="muted">Los meses sin marca mantienen el total anterior. El guion indica un reto sin publicar.</p>'+
  '<h3>Mis retos completados</h3><ul>'+rows+'</ul></section>';
}
async function loadPersonalSeason(){
 if(!state.user||!state.profile||!el('perfilusuario').classList.contains('active'))return;
 const revision=++profileRevision,user=state.user;
 seasonPanel.textContent='Consultando tu temporada…';
 try{
  const {data,error}=await sb.rpc('ttrail_my_season_2027',{});
  if(revision!==profileRevision||user!==state.user)return;
  if(error)throw error;
  renderSeason(data);
 }catch{
  if(revision!==profileRevision||user!==state.user)return;
  seasonPanel.innerHTML='<p>No se pudo cargar tu temporada.</p><button class="btn dark" type="button">Reintentar</button>';
  seasonPanel.querySelector('button').onclick=loadPersonalSeason;
 }
}
window.ttrailPersonalSeason=loadPersonalSeason;
async function load(){
 profileRevision++;
 seasonPanel.hidden=true;
 seasonPanel.replaceChildren();
 el('t27Own').parentElement.hidden=true;
 el('t27Own').replaceChildren();
 el('seasonLogin').hidden=false;
 el('seasonLogin').textContent='Inicia sesión con tu correo para ver tu temporada.';
 clearDashboard();
 const version=++loadVersion;
 const {data:{user}}=await sb.auth.getUser();
 if(version!==loadVersion)return;
 state.user=user;
 el('t27Challenges').replaceChildren();
 el('ranking27').hidden=el('participation27').hidden=true;
 el('homeRetoFallback').hidden=false;
 el('homeCurrentReto').hidden=true;
 el('homeCurrentRetoTitle').textContent='';
 el('t27AnnualRetos').replaceChildren();
 if(!user){root.hidden=true;el('homeCurrentReto').hidden=true;el('homeCurrentRetoTitle').textContent='';state.profile=null;state.athletes=[];state.challenges=[];state.events=[];for(const id of ['t27Athletes','markAthlete','t27ImportChallenge','homeBreakdown','t27Challenges','t27RankChallenge','t27Reviews','t27Own','t27Ranking','t27Participation','t27AnnualRetos','t27AthleteSelect','t27ManageSelect','t27DrawAudit'])el(id).replaceChildren();for(const panel of document.querySelectorAll('.ttrail-account-panel')){
   panel.hidden=true;
   for(const form of panel.querySelectorAll('form'))form.reset();
  }
  for(const status of document.querySelectorAll('[data-t27-status]'))status.textContent='';
  el('t27ImportFile').value='';el('markValue').value='';
  historyVersion++;el('t27HistoryPrev').disabled=true;resetImport();el('t27History').replaceChildren();el('t27HistoryNext').disabled=true;return;}
 const {data:profile}=await sb.from('ttrail_athletes').select('id,role,tcenter_enabled').eq('id',user.id).maybeSingle();
 if(version!==loadVersion)return;
 state.profile=profile;
 if(profile?.role==='admin')loadDashboard();
 const tcAccess=!!(profile?.tcenter_enabled||['admin','coach'].includes(profile?.role));
 root.hidden=profile?.role!=='admin';
 el('t27ProfilePanel').hidden=!profile;
 seasonPanel.hidden=!profile;
 el('seasonLogin').hidden=!!profile;
 el('seasonLogin').textContent=profile?'':'Completa tu alta desde Inicio para acceder a tu temporada.';
 if(profile)loadPersonalSeason();
 el('t27TcPanel').hidden=!tcAccess;
 el('t27Admin').hidden=profile?.role!=='admin';
 el('t27CoachAttendance').hidden=!['admin','coach'].includes(profile?.role);
 el('t27Athlete').hidden=!profile;
 el('t27EventSubmit').hidden=!profile?.tcenter_enabled;
 if(!profile)return;
 await loadAthletes();
 if(version!==loadVersion)return;
 await Promise.all([loadChallenges(),tcAccess?loadEvents():Promise.resolve()]);
 if(version!==loadVersion)return;
 await loadOwn();
 if(version!==loadVersion)return;
 if(profile?.role==='admin')await loadReviews();
}
async function loadAthletes(){
 const version=loadVersion;
 const data=[];
 for(let offset=0;;offset+=250){
  const {data:page,error}=await sb.from('ttrail_athletes').select('id,display_name,sex,tcenter_enabled,role')
   .order('display_name').order('id').range(offset,offset+249);
  if(version!==loadVersion)return;
  if(error)return msg(error.message,true);
  data.push(...page);
  if(page.length<250)break;
 }
 state.athletes=data;resetImport();
 el('t27Athletes').innerHTML=state.profile?.role!=='admin'?'':table(state.athletes.map(a=>'<tr>'+cell(a.display_name)+cell(a.sex||'—')+cell(a.tcenter_enabled?'Sí':'No')+cell(a.role)+'</tr>'),['Atleta','Sexo','T-Center','Rol']);
 const options=state.athletes.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.display_name)+'</option>').join('');
 el('t27AthleteSelect').innerHTML=['admin','coach'].includes(state.profile?.role)?state.athletes.filter(a=>a.tcenter_enabled).map(a=>'<option value="'+esc(a.id)+'">'+esc(a.display_name)+'</option>').join(''):'';
 if(state.profile?.role==='admin'){el('t27ManageSelect').innerHTML='<option value="">Nuevo atleta</option><option value="link">Vincular cuenta existente</option>'+state.athletes.map(optionFor).join('');syncProfile();el('markAthlete').innerHTML=state.athletes.map(optionFor).join('');}
}
async function loadChallenges(){
 const version=loadVersion;
 const {data,error}=await sb.from('ttrail_challenges').select('id,title,description,season,month,metric,published_at').eq('season',2027).order('month');
 if(version!==loadVersion)return;
 if(error)return msg(error.message,true);
 state.challenges=(data||[]).filter(c=>state.profile?.role==='admin'||new Date(c.published_at)<=new Date());resetImport();
 const date=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',month:'numeric',year:'numeric'}).formatToParts(new Date());
 const datePart=type=>Number(date.find(part=>part.type===type)?.value);
 const current=state.challenges.find(c=>c.season===datePart('year')&&c.month===datePart('month')&&new Date(c.published_at)<=new Date());
 const published=state.challenges.filter(c=>new Date(c.published_at)<=new Date());
 const preseason=!published.length&&datePart('year')<2027;
 const heading='¡Prepárate para la Liga TTRAIL 2027!';
 const intro='12 meses. 12 retos. Una temporada para superarte. El primer reto se desvelará el 1 de enero de 2027.';
 el('homeRetoHeading').textContent=preseason?heading:current?'Reto del mes':'Liga de Retos 2027';
 el('homeCurrentRetoTitle').textContent=preseason?intro:current?current.title+' · '+current.description:
  published.length?'Consulta los retos publicados y las clasificaciones.':'El calendario se actualizará cuando se publique el primer reto.';
 el('homeCurrentReto').hidden=!state.profile;
 el('homeRetoFallback').hidden=!!state.profile;
 el('homeBreakdown').hidden=!published.length;
 el('ranking27').hidden=!published.length;
 el('participation27').hidden=!published.length;
 el('t27ImportChallenge').innerHTML=state.challenges.filter(c=>new Date(c.published_at)<=new Date()).map(c=>'<option value="'+esc(c.id)+'">'+esc(months[c.month]+' · '+c.title)+'</option>').join('');

 if(!el('t27ImportChallenge').options.length)el('t27ImportChallenge').innerHTML='<option value="">Sin retos publicados todavía</option>';
 updateUnit();
 const cards=months.slice(1).map((name,i)=>{
  const month=i+1,c=state.challenges.find(x=>x.month===month);
  if(c){
   const live=published.includes(c);
   return '<div class="month27 '+(live?'live':'planned')+'"><div class="when">'+name+
    '<span class="pill">'+(live?'Publicado':'Programado')+'</span></div><b>'+esc(c.title)+
    '</b><small>'+esc(c.metric)+'</small><p>'+esc((c.description||'').split(' Validación mediante')[0])+'</p></div>';
  }
  const future=datePart('year')<2027||(datePart('year')===2027&&month>datePart('month'));
  return '<div class="month27"><div class="when">'+name+
   '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="8" width="14" height="10" rx="2"/><path d="M6 8V6a4 4 0 018 0v2M10 12v3"/></svg></div><small>'+
   (future?'Disponible el 01/'+String(month).padStart(2,'0'):'Sin publicar')+'</small></div>';
 }).join('');
 el('t27Challenges').innerHTML=(preseason?'<div class="season-intro"><strong>'+heading+'</strong><p>'+intro+'</p></div>':'')+
  '<div class="months27">'+cards+'</div><p class="muted">Validación: captura o fotografía de la actividad registrada en Strava, Garmin Connect o plataforma similar. El análisis mediante IA es opcional.</p>';
 await Promise.all([loadChallengeRanking(),loadParticipation()]);
}
async function loadEvents(){
 const version=loadVersion;
 const {data,error}=await sb.from('ttrail_events').select('id,event_date,title,kind,official').gte('event_date','2027-01-01').lte('event_date','2027-12-31').order('event_date');
 if(version!==loadVersion)return;
 if(error)return msg(error.message,true);
 state.events=data||[];
 el('t27Events').innerHTML=table(state.events.map(e=>'<tr>'+cell(e.event_date)+cell(e.title)+cell(kindNames[e.kind]||e.kind)+cell(e.official?'Oficial':'Borrador')+'</tr>'),['Fecha','Evento','Tipo','Estado']);
 el('t27EventSelect').innerHTML=state.events.filter(e=>e.official).map(e=>'<option value="'+esc(e.id)+'">'+esc(e.event_date+' · '+e.title)+'</option>').join('');
}
async function loadOwn(){
 const version=loadVersion;
 if(!state.user)return;
 const [tc,ch]=await Promise.all([sb.from('ttrail_tc_entries').select('activity_date,kind,status').eq('athlete_id',state.user.id).order('activity_date',{ascending:false}).limit(20),sb.from('ttrail_challenge_entries').select('mark,status,challenge_id').eq('athlete_id',state.user.id).limit(30)]);
 if(version!==loadVersion)return;
 if(tc.error||ch.error)return msg((tc.error||ch.error).message,true);
 const names=new Map(state.challenges.map(c=>[c.id,c.title]));
 const otherMarks=(ch.data||[]).filter(e=>e.status!=='approved'||!names.has(e.challenge_id));
 el('t27Own').parentElement.hidden=!tc.data?.length&&!otherMarks.length;
 el('t27Own').innerHTML=table([...(tc.data||[]).map(e=>'<tr>'+cell(e.activity_date)+cell(kindNames[e.kind]||e.kind)+cell(({pending:'Pendiente',approved:'Aprobado',rejected:'Rechazado'})[e.status]||e.status)+'</tr>'),...otherMarks.map(e=>'<tr>'+cell(names.get(e.challenge_id)||'Reto')+cell(displayMark(e.challenge_id,e.mark))+cell(({pending:'Pendiente',approved:'Aprobado',rejected:'Rechazado'})[e.status]||e.status)+'</tr>')],['Fecha / reto','Actividad / marca','Estado']);
}
async function loadReviews(){
 const version=loadVersion;
 const [tc,ch]=await Promise.all([sb.from('ttrail_tc_entries').select('id,athlete_id,activity_date,kind,status,evidence_url,distance_km,elevation_m').eq('status','pending').order('created_at').limit(100),sb.from('ttrail_challenge_entries').select('id,athlete_id,challenge_id,mark,evidence_url').eq('status','pending').order('created_at').limit(100)]);
 if(version!==loadVersion)return;
 if(tc.error||ch.error)return msg((tc.error||ch.error).message,true);
 const names=new Map(state.athletes.map(a=>[a.id,a.display_name]));
 const challenges=new Map(state.challenges.map(c=>[c.id,c.title]));
 const rows=[...(tc.data||[]).map(e=>({table:'ttrail_tc_entries',...e,detail:e.activity_date+' · '+(kindNames[e.kind]||e.kind)+(e.distance_km!=null?' · '+e.distance_km+' km':'')+(e.elevation_m!=null?' · +'+e.elevation_m+' m':'')})),...(ch.data||[]).map(e=>({table:'ttrail_challenge_entries',...e,detail:(challenges.get(e.challenge_id)||'Reto')+' · '+displayMark(e.challenge_id,e.mark)}))];
 const target=el('t27Reviews');target.replaceChildren();
 if(!rows.length){target.textContent='No hay registros pendientes.';return;}
 for(const r of rows){
  const div=document.createElement('div');div.style='padding:12px 0;border-bottom:1px solid #ddd';
  const span=document.createElement('span');span.textContent=(names.get(r.athlete_id)||'Atleta')+' · '+r.detail+' ';div.append(span);
  if(r.evidence_url&&/^https:\/\//i.test(r.evidence_url)){const a=document.createElement('a');a.href=r.evidence_url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Evidencia';div.append(a);}
  window.ttrailEvidenceButton(div,r.evidence_url);
  for(const [title,status] of [['Aprobar','approved'],['Rechazar','rejected']]){
   const btn=document.createElement('button');btn.textContent=title;btn.className='btn '+(status==='approved'?'red':'light');btn.style.margin='4px';
   btn.onclick=async()=>{btn.disabled=true;const {data,error}=await sb.from(r.table).update({status,reviewed_by:state.user.id,reviewed_at:new Date().toISOString()}).eq('id',r.id).eq('status','pending').select('id');if(error||!data?.length){msg(error?.message||'No se ha actualizado el registro.',true);btn.disabled=false;return;}msg('Registro '+(status==='approved'?'aprobado':'rechazado'));await Promise.all([loadReviews(),loadChallengeRanking(),loadParticipation(),loadOwn(),loadDashboard(),window.ttrailRefreshScores?.()]);};
   div.append(btn);
  }
  target.append(div);
 }
}
async function rankingPages(name, params){
 const rows=[];
 for(let offset=0;;offset+=250){
  const {data,error}=await sb.rpc(name,{...params,p_offset:offset});
  if(error)throw error;
  rows.push(...data);
  if(data.length<250)return rows;
 }
}
async function loadChallengeRanking(){
 const selector=el('t27RankChallenge');
 const target=el('t27Ranking');
 const challengeId=selector.value;
 selector.innerHTML=state.challenges
  .filter(c=>new Date(c.published_at)<=new Date())
  .map(c=>'<option value="'+esc(c.id)+'">'+esc(months[c.month]+' · '+c.title)+'</option>').join('');
 if([...selector.options].some(option=>option.value===challengeId))selector.value=challengeId;
 const chosen=selector.value;
 if(!chosen){target.textContent='Todavía no hay retos publicados.';return;}
 const user=state.user;
 target.textContent='Cargando clasificación…';
 try{
  const rows=await rankingPages('ttrail_retos_monthly',{p_challenge:chosen});
  if(user!==state.user||chosen!==selector.value)return;
  const sex=el('t27RankSex').value;
  const filtered=rows.filter(row=>(sex==='all'||row.sex===sex));
  if(!filtered.length){target.textContent=rows.length?'Aún no hay marcas en esta categoría.':'La clasificación aparecerá cuando se apruebe la primera marca.';return;}
  target.innerHTML=table(filtered.map(row=>'<tr>'+cell(row.category_rank)+cell(row.display_name)+cell(row.sex)+cell(displayMark(chosen,row.mark))+'</tr>'),['Puesto en categoría','Atleta','Sexo','Marca']);
 }catch(error){
  if(user===state.user&&chosen===selector.value)target.textContent='No se pudo consultar la clasificación.';
 }
}
async function loadParticipation(){
 const user=state.user;
 el('t27Participation').textContent='Cargando participación…';
 el('t27AnnualRetos').textContent='Cargando clasificación anual…';
 let rows;
 try{
  rows=await rankingPages('ttrail_retos_annual',{p_season:2027});
 }catch(error){
  if(user!==state.user)return;
  el('t27Participation').textContent='No se pudo consultar la participación.';
  el('t27AnnualRetos').textContent='No se pudo consultar la clasificación anual.';
  return;
 }
 if(user!==state.user)return;
 const participation=[...rows].sort((a,b)=>b.participations-a.participations||b.best_streak-a.best_streak);
 el('t27Participation').innerHTML=table(participation.map(row=>'<tr>'+cell(row.display_name)+cell(row.participations)+cell(row.best_streak)+'</tr>'),['Atleta','Meses con resultado','Mejor racha']);
 el('t27AnnualRetos').innerHTML=table(rows.map(row=>'<tr>'+cell(row.category_rank)+cell(row.display_name)+cell(row.sex)+cell(row.participation_points)+cell(row.podium_points)+cell(row.streak_points)+cell(row.annual_bonus)+cell(row.points)+'</tr>'),['Puesto categoría','Atleta','Sexo','Participación','Podios','Rachas','Bonus anual','Total']);
 el('participation27').hidden=!rows.length;
 if(!rows.length)el('t27AnnualRetos').textContent='La clasificación anual se actualizará con las primeras marcas aprobadas.';
 const own=rows.find(row=>row.athlete_id===user?.id);
 el('homeChallenges').textContent=own?.participations??0;
 el('homeRetosPoints').textContent=own?.points??0;
 el('homeStreak').textContent=(own?.best_streak??0)+' meses';
 el('homeBonus').textContent=own?.annual_bonus??0;
 el('homeBreakdown').textContent=own?pointsSummary(own):'Sin marcas aprobadas.';
 el('homeChallengeRank').textContent=own?'#'+own.category_rank:'—';
}
async function submit(form,tableName,payload,after){
 const btn=form.querySelector('button[type=submit]');btn.disabled=true;
 try{const file=form.elements.namedItem('evidence_file')?.files[0];if(file&&payload.evidence_url)throw Error('Adjunta un archivo o un enlace, no ambos.');if(file)payload.evidence_url=await window.ttrailUploadEvidence(file,state.user.id);
 const {error}=await sb.from(tableName).insert(payload);if(error)throw error;
 form.reset();msg('Guardado correctamente.');if(after)await after();
 }catch(e){msg(e.message,true)}finally{btn.disabled=false;}
}
el('t27ManualAttendance').onsubmit=async ev=>{ev.preventDefault();const f=ev.target;await submit(f,'ttrail_tc_entries',{athlete_id:f.elements.namedItem('athlete_id').value,kind:f.elements.namedItem('kind').value,activity_date:f.elements.namedItem('activity_date').value,submitted_by:state.user.id},state.profile?.role==='admin'?loadReviews:null)};

el('t27NewEvent').onsubmit=async ev=>{ev.preventDefault();const f=ev.target;await submit(f,'ttrail_events',{event_date:f.elements.namedItem('event_date').value,title:f.elements.namedItem('title').value.trim(),kind:f.elements.namedItem('kind').value,official:f.elements.namedItem('official').checked},loadEvents)};

el('t27NewEventEntry').onsubmit=async ev=>{ev.preventDefault();const f=ev.target;const e=state.events.find(x=>x.id===f.elements.namedItem('event_id').value);if(!e)return msg('Selecciona un evento oficial.',true);await submit(f,'ttrail_tc_entries',{athlete_id:state.user.id,event_id:e.id,activity_date:e.event_date,kind:e.kind,evidence_url:f.elements.namedItem('evidence_url').value.trim()||null},loadOwn)};
el('t27RankChallenge').onchange=loadChallengeRanking;el('t27RankSex').onchange=loadChallengeRanking;
const manage=el('t27ManageAthlete'),field=n=>manage.elements.namedItem(n);
async function adminCall(body){const {data,error}=await sb.functions.invoke('ttrail-admin-athletes',{body});if(error){let detail;try{detail=await error.context?.json()}catch{}throw Error(detail?.error||error.message);}return data;}
function syncProfile(){
 const id=field('id').value,a=state.athletes.find(x=>x.id===id);
 field('email').disabled=!!a;
 field('email').value='';
 field('display_name').value=a?.display_name||'';
 field('sex').value=a?.sex||'H';
 field('tcenter_enabled').checked=!!a?.tcenter_enabled;
 field('role').value=a?.role||'athlete';
 field('role').disabled=!id||id===state.user?.id;
 el('t27Invite').disabled=!a;
}
el('t27ManageSelect').onchange=syncProfile;
manage.onsubmit=async e=>{
 e.preventDefault();
 if(state.profile?.role!=='admin')return;
 const button=manage.querySelector('[type=submit]'),user=state.user;
 const id=field('id').value,email=field('email').value.trim().toLowerCase();
 const display_name=field('display_name').value.trim(),sex=field('sex').value;
 const role=field('role').value,tcenter_enabled=field('tcenter_enabled').checked;
 if(display_name.length<2)return msg('Indica un nombre válido.',true);
 if(role==='admin'&&state.athletes.find(a=>a.id===id)?.role!=='admin'&&!confirm('¿Conceder permisos de administración a '+display_name+'?'))return;
 button.disabled=true;
 try{
  if(!id)await adminCall({action:'create',email,display_name,sex,tcenter_enabled});
  else{
   const {error}=await sb.rpc('ttrail_admin_save_athlete',{p_id:id==='link'?null:id,p_email:id==='link'?email:null,
    p_name:display_name,p_sex:sex,p_tcenter:tcenter_enabled,p_role:role});
   if(error)throw error;
  }
  if(user!==state.user)return;
  msg('Perfil guardado.');
  await Promise.all([loadAthletes(),loadDashboard()]);
 }catch(err){if(user===state.user)msg(err.message,true)}
 finally{button.disabled=false}
};
el('t27Invite').onclick=async()=>{const id=field('id').value;const a=state.athletes.find(a=>a.id===id);if(!a)return;if(!confirm('¿Enviar código de acceso a '+a.display_name+'?'))return;el('t27Invite').disabled=true;try{const data=await adminCall({action:'invite',id});msg(data.message)}catch(e){msg(e.message,true)}finally{el('t27Invite').disabled=!state.athletes.some(x=>x.id===field('id').value)}};
function pointsSummary(row){
 return 'Participación '+row.participation_points+' · Podios '+row.podium_points+
  ' · Rachas '+row.streak_points+' · Bonus anual '+row.annual_bonus+' · Total '+row.points;
}
const normalizeName=value=>String(value).normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
const optionFor=a=>'<option value="'+esc(a.id)+'">'+esc(a.display_name+' · '+(a.sex==='H'?'Masculino':a.sex==='M'?'Femenino':'Sexo pendiente')+(state.athletes.filter(x=>normalizeName(x.display_name)===normalizeName(a.display_name)).length>1?' · '+a.id.slice(-6):''))+'</option>';
const reto=id=>state.challenges.find(c=>c.id===id);
function displayMark(id,value,metric=reto(id)?.metric){
 if(metric!=='Tiempo')return value+({Distancia:' m','Desnivel +':' m+',Participantes:' participantes'}[metric]||'');
 const ms=Math.round(value*1000);
 const parts=[Math.floor(ms/60000)%60,Math.floor(ms/1000)%60];
 if(ms>=3600000)parts.unshift(Math.floor(ms/3600000));
 return parts.map(n=>String(n).padStart(2,'0')).join(':')+(ms%1000?','+String(ms%1000).padStart(3,'0'):'');
}
function parseMark(metric,raw){
 const text=String(raw).trim().toLowerCase().replace(',','.');
 let n;
 if(metric==='Tiempo'){
  if(/^\d+(:[0-5]\d){1,2}(\.\d{1,3})?$/.test(text))
   n=text.split(':').reduce((total,part)=>total*60+Number(part),0);
  else if(/^\d+(\.\d{1,3})?\s*s?$/.test(text))n=parseFloat(text);
 }else if(metric==='Participantes'){
  if(/^\d+$/.test(text))n=Number(text);
 }else if(/^\d+(\.\d{1,3})?\s*(km|m\+?)?$/.test(text)){
  n=parseFloat(text)*(text.endsWith('km')?1000:1);
 }
 if(!(n>=0.001&&n<=1e8))throw Error('Resultado inválido para '+metric);
 return Number(n.toFixed(3));
}
let revision=0,preview=null;
const panel=el('t27ImportPreview'),commit=el('t27CommitImport');
function resetImport(){
 revision++;preview=null;commit.disabled=true;panel.replaceChildren();
}
function updateUnit(){
 const metric=reto(el('t27ImportChallenge').value)?.metric;
 el('markUnit').textContent=({Tiempo:'Tiempo (mm:ss, h:mm:ss o segundos)',Participantes:'Número de participantes',
  Distancia:'Distancia (m o km)','Desnivel +':'Desnivel acumulado (m+)'}[metric]||'Resultado');
}
for(const id of ['markSource','markAthlete','markYear','markValue','t27ImportChallenge','t27ImportFile']){
 el(id).oninput=resetImport;
 el(id).onchange=()=>{
  resetImport();updateUnit();
  el('manualFields').hidden=el('markSource').value!=='manual';
  el('fileFields').hidden=!el('manualFields').hidden;
 };
}
async function readFile(file){
 if(!file||!(/\.(csv|xlsx?)$/i.test(file.name)))throw Error('Selecciona un CSV o Excel.');
 if(file.size>5000000)throw Error('El archivo supera 5 MB.');
 const csv=/\.csv$/i.test(file.name);
 const book=csv?XLSX.read(await file.text(),{type:'string',raw:true,FS:';'}):
  XLSX.read(await file.arrayBuffer(),{type:'array',cellNF:true});
 const sheet=book.Sheets[book.SheetNames[0]];
 if(!sheet?.['!ref'])throw Error('Hoja vacía.');
 const range=XLSX.utils.decode_range(sheet['!ref']);
 if(range.e.c>3||range.e.r>500||range.s.r||range.s.c)throw Error('Usa A1:D501 con la cabecera en la primera fila.');
 const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',blankrows:true});
 if(rows.shift()?.map(normalizeName).join(';')!=='ano;mes;atleta;resultado')throw Error('Usa la cabecera año;mes;atleta;resultado.');
 return rows.map((row,i)=>{
  const cell=sheet['D'+(i+2)];
  if(cell?.f)throw Error('Fila '+(i+2)+': sustituye la fórmula por su valor.');
  if(cell?.t==='n'&&XLSX.SSF.is_date(cell.z||'')){
   if(cell.v<0||cell.v>=1)throw Error('Fila '+(i+2)+': usa tiempo como texto.');
   row[3]=(cell.v*86400).toFixed(3)+'s';
  }
  return {row,line:i+2};
 }).filter(x=>x.row.some(v=>String(v).trim()));
}
async function validateBatch(items,source,version){
 if(version!==revision)return;
 commit.disabled=true;preview=null;panel.replaceChildren();
 const seen=new Set(),rows=[];
 for(const item of items){
  const [year,month,name,raw]=item.row;
  try{
   if(item.row.length!==4||String(year).trim()!=='2027'||!/^\d{1,2}$/.test(String(month).trim()))throw Error('Revisa año, mes y columnas.');
   const c=state.challenges.find(c=>c.month===Number(month)&&new Date(c.published_at)<=new Date());
   if(!c)throw Error('Mes sin reto publicado.');
   const matches=state.athletes.filter(a=>item.id?a.id===item.id:normalizeName(a.display_name)===normalizeName(name));
   if(!matches.length)throw Error('Atleta desconocido: '+name);
   if(matches.length>1){
    const label=document.createElement('label');
    label.textContent='Fila '+item.line+' · Nombre ambiguo: '+name;
    const select=document.createElement('select');
    select.innerHTML='<option value="">Elige atleta</option>'+matches.map(optionFor).join('');
    select.onchange=()=>{if(select.value){item.id=select.value;validateBatch(items,source,version)}};
    label.append(select);panel.append(label);continue;
   }
   const key=matches[0].id+c.id;
   if(seen.has(key))throw Error('Atleta y mes duplicados.');
   seen.add(key);
   rows.push({athlete_id:matches[0].id,challenge_id:c.id,mark:parseMark(c.metric,raw)});
  }catch(e){
   const p=document.createElement('p');p.textContent='Fila '+item.line+' · '+e.message;panel.append(p);
  }
 }
 if(rows.length!==items.length)return;
 try{
  const {data,error}=await sb.rpc('ttrail_admin_import_marks',{p_rows:rows,p_source:source,p_confirm:false});
  if(version!==revision)return;
  if(error)throw error;
  panel.innerHTML=table(data.map(r=>{
   const a=state.athletes.find(a=>a.id===r.athlete_id),c=reto(r.challenge_id);
   return '<tr>'+cell(a.display_name+' · '+a.id.slice(-6))+cell(months[c.month]+' · '+c.title)+
    cell(r.expected==null?'Alta':displayMark(c.id,r.expected))+cell(displayMark(c.id,r.mark))+'</tr>';
  }),['Atleta','Reto','Anterior','Nuevo']);
  preview={p_rows:data,p_source:source};commit.disabled=false;
 }catch(e){if(version===revision)panel.textContent=e.message}
}
el('t27PreviewImport').onclick=async()=>{
 resetImport();
 const version=revision;
 try{
  let source=el('markSource').value,items;
  if(source==='manual'){
   const c=reto(el('t27ImportChallenge').value);
   if(!c)throw Error('No hay retos publicados.');
   items=[{id:el('markAthlete').value,line:1,row:[el('markYear').value,c.month,'',el('markValue').value]}];
  }else{
   const file=el('t27ImportFile').files[0];
   items=await readFile(file);
   if(source==='file')source=/\.csv$/i.test(file.name)?'csv':'excel';
  }
  if(!items.length||items.length>500)throw Error('Se admiten entre 1 y 500 marcas.');
  await validateBatch(items,source,version);
 }catch(e){if(version===revision)panel.textContent=e.message}
};
commit.onclick=async()=>{
 if(!preview)return;
 const changes=preview.p_rows.filter(r=>r.expected!=null).length;
 if(!confirm('¿Confirmas las capturas y la aprobación de '+preview.p_rows.length+' marcas? Se corregirán '+changes+' resultados existentes.'))return;
 const version=revision;
 commit.disabled=true;
 const {data,error}=await sb.rpc('ttrail_admin_import_marks',{...preview,p_confirm:true});
 if(version!==revision)return;
 resetImport();
 if(error){panel.textContent=error.message;return}
 panel.textContent=data.length===1?'Marca aprobada y registrada.':data.length+' marcas aprobadas y registradas.';
 await Promise.all([loadChallengeRanking(),loadParticipation(),loadOwn(),loadHistory(0),loadDashboard()]);
};
const drawForm=el('t27Draw');
async function loadDrawAudit(){
 const user=state.user;
 const month=Number(drawForm.elements.month.value);
 const {data,error}=await sb.rpc('ttrail_tc_draw_audit',{p_season:2027,p_month:month});
 if(user!==state.user||month!==Number(drawForm.elements.month.value))return;
 if(error){el('t27DrawAudit').textContent='No se pudo consultar la auditoría.';return;}
 const names=new Map(state.athletes.map(a=>[a.id,a.display_name]));
 el('t27DrawAudit').innerHTML=table(data.map(draw=>'<tr>'+cell(draw.points)+cell(draw.drawn_order.map(id=>names.get(id)||id).join(' → '))+cell(new Date(draw.conducted_at).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}))+cell(draw.current_result?'Vigente':'Histórico')+'</tr>'),['Puntos','Orden del sorteo','Fecha (Madrid)','Estado']);
}
el('t27DrawAuditButton').onclick=loadDrawAudit;
drawForm.onsubmit=async ev=>{
 ev.preventDefault();
 if(state.profile?.role!=='admin'||!confirm('¿Confirmar el sorteo oficial de este empate?'))return;
 const user=state.user;
 const button=drawForm.querySelector('[type=submit]');
 button.disabled=true;
 try{
  const {error}=await sb.rpc('ttrail_tc_conduct_draw',{p_season:2027,p_month:Number(drawForm.elements.month.value),p_points:Number(drawForm.elements.points.value)});
  if(user!==state.user)return;
  if(error)throw error;
  msg('Sorteo registrado.');
  await Promise.all([loadDrawAudit(),window.ttrailRefreshScores()]);
 }catch(error){if(user===state.user)msg(error.message,true);}
 finally{button.disabled=false;}
};
for(const b of document.querySelectorAll('[data-admin-tab]'))b.onclick=()=>{for(const x of document.querySelectorAll('[data-admin-tab]'))x.setAttribute('aria-pressed',String(x===b));for(const x of document.querySelectorAll('[data-admin-section]'))x.hidden=x.dataset.adminSection!==b.dataset.adminTab;};
for(const b of document.querySelectorAll('[data-import-method]'))b.onclick=()=>{for(const x of document.querySelectorAll('[data-import-method]'))x.setAttribute('aria-pressed',String(x===b));el('markSource').value=b.dataset.importMethod;el('markSource').onchange();};
let historyOffset=0,historyVersion=0;
async function loadHistory(offset){
 const version=++historyVersion,user=state.user;
 const target=el('t27History'),next=el('t27HistoryNext');
 next.disabled=true;el('t27HistoryPrev').disabled=true;
 if(state.profile?.role!=='admin')return;
 target.textContent='Consultando histórico…';
 const {data,error}=await sb.rpc('ttrail_admin_mark_history',{p_offset:offset});
 if(version!==historyVersion||user!==state.user||state.profile?.role!=='admin')return;
 if(error){target.textContent='No se pudo consultar el histórico: '+error.message;return;}
 historyOffset=offset;
 target.innerHTML=table(data.slice(0,100).map(r=>'<tr>'+cell(new Date(r.recorded_at).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}))+cell(r.actor_name)+cell(r.source)+cell(r.athlete_name)+cell(r.challenge_title)+cell(r.previous_mark==null?'Alta':displayMark(r.challenge_id,r.previous_mark))+cell(displayMark(r.challenge_id,r.new_mark))+cell(r.batch)+'</tr>'),['Fecha','Administrador','Origen','Atleta','Reto','Anterior','Nuevo','Lote']);
 next.disabled=data.length<=100;
 el('t27HistoryPrev').disabled=offset===0;
}
el('t27HistoryLoad').onclick=()=>loadHistory(0);
el('t27HistoryPrev').onclick=()=>loadHistory(Math.max(0,historyOffset-100));
el('t27HistoryNext').onclick=()=>loadHistory(historyOffset+100);
window.ttrailWorkspaceRefresh=load;
sb.auth.onAuthStateChange(()=>setTimeout(load,0));load();
})();