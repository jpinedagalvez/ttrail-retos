(function(){
'use strict';
const URL='https://stczajnyopbndppqlwww.supabase.co';
const KEY='sb_publishable_8o54ll-FIQvptpPZusN5yw_Js7GJQMH';
const api=window.supabase;
if(!api){document.getElementById('ttrailAuthStatus').textContent='No se pudo cargar la conexión. Recarga la página.';return;}
const sb=api.createClient(URL,KEY),$=id=>document.getElementById(id);
window.ttrailDb=sb;
window.ttrailUploadEvidence=async(file,userId)=>{
 if(!file)return null;
 const ext=file.name.split('.').pop().toLowerCase(),types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gpx:'application/gpx+xml',fit:'application/octet-stream',tcx:'application/vnd.garmin.tcx+xml'};
 if(!types[ext]||file.size>10485760||!file.size)throw Error('Archivo no admitido o superior a 10 MB.');
 const path=userId+'/'+crypto.randomUUID()+'.'+ext;
 const {error}=await sb.storage.from('ttrail-evidence').upload(path,file,{contentType:types[ext],upsert:false});
 if(error)throw error;
 return 'private:'+path;
};
window.ttrailEvidenceButton=(parent,value)=>{
 if(!value?.startsWith('private:'))return;
 const b=document.createElement('button');b.type='button';b.textContent='Descargar evidencia';b.className='btn light';
 b.onclick=async()=>{b.disabled=true;try{const {data,error}=await sb.storage.from('ttrail-evidence').download(value.slice(8));if(error)throw error;const url=window.URL.createObjectURL(data),link=document.createElement('a');link.href=url;link.download='evidencia.'+value.split('.').pop();link.click();setTimeout(()=>window.URL.revokeObjectURL(url),1000);}catch(e){alert('No se pudo descargar la evidencia.');}finally{b.disabled=false;}};
 parent.append(b);
};
let current=null,athlete=null;
let refreshVersion=0;
const season=2027;
const notify=(msg)=>{$('ttrailAuthStatus').textContent=msg};
const safe=(x)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function refresh(){
 const version=++refreshVersion;
 const {data:{user},error}=await sb.auth.getUser();
 if(version!==refreshVersion)return;
 window.ttrailJoinNeeded=false;$('joinBox').hidden=true;
 const wasSignedIn=!!current;
 current=error?null:user;athlete=null;window.ttrailIsAdmin=false;
 window.ttrailCanAccessTcenter=false;

 $('ttrailLogin').hidden=!!current;$('ttrailLogged').hidden=!current;
 if(!current){
  for(const id of ['tcNav','tcMobileNav','adminMobileNav'])$(id).hidden=true;
  if(wasSignedIn){
   for(const id of ['ttrailEmail','ttrailOtp','ttrailTcEvidence','ttrailTcFile'])$(id).value='';
   $('newAccount').checked=false;
   $('ttrailEmailShown').textContent='';
   $('ttrailOtpWrap').hidden=true;
  }
  for(const id of ['tcMonth','ttrailTcSexFilter','ttrailTcActivityFilter'])$(id).onchange=null;
  if(['tcenter','tcmes','ttrail2027Workspace','adminp'].includes(document.querySelector('.page.active')?.id))go('inicio');
  for(const id of ['homeChallenges','homeChallengeRank','homeTcenterRank','homeRetosPoints','homeStreak','homeBonus','homeTcPoints'])$(id).textContent='—';for(const id of ['homeTcStat','homeTcPointsCard','homeTcAction','ttrailTcEntry'])$(id).hidden=true;$('ttrailMyEntries').replaceChildren();$('ttrailReviewQueue').replaceChildren();$('adminp').hidden=true; $('ttrailAnnualScores').textContent='Accede para consultar la clasificación.';$('ttrailMonthlyScores').textContent='Accede para consultar la clasificación.';$('homeGreeting').textContent='Accede con tu email para ver tus posiciones, puntos y participaciones.';$('adminNavBtn')?.style.setProperty('display','none');return;}
 $('ttrailEmailShown').textContent=current.email||'Atleta';
 const p=await sb.from('ttrail_athletes').select('display_name,role,tcenter_enabled').eq('id',current.id).maybeSingle();
 if(version!==refreshVersion)return;
 if(p.error){for(const id of ['tcNav','tcMobileNav','adminMobileNav'])$(id).hidden=true;$('adminNavBtn')?.style.setProperty('display','none');notify('No se pudo leer el perfil: '+p.error.message);return;}
 athlete=p.data;for(const id of ['homeTcStat','homeTcPointsCard','homeTcAction'])$(id).hidden=!athlete?.tcenter_enabled;window.ttrailIsAdmin=athlete?.role==='admin';
 window.ttrailCanAccessTcenter=!!(athlete?.tcenter_enabled||['coach','admin'].includes(athlete?.role));
 for(const id of ['tcNav','tcMobileNav'])$(id).hidden=!window.ttrailCanAccessTcenter;
 $('adminMobileNav').hidden=!window.ttrailIsAdmin;
 if(!window.ttrailCanAccessTcenter&&['tcenter','tcmes'].includes(document.querySelector('.page.active')?.id))go('inicio');
 $('homeGreeting').textContent=athlete?'Hola, '+athlete.display_name+'. Tu temporada TTRAIL.':'Completa el alta en esta página para acceder a la liga.';
 $('adminNavBtn')?.style.setProperty('display',athlete?.role==='admin'?'':'none');
 $('adminp').hidden=athlete?.role!=='admin';
 $('ttrailTcEntry').hidden=!athlete?.tcenter_enabled;
 $('tcProfileAction').disabled=!athlete?.tcenter_enabled;
 $('tcProfileAction').textContent=athlete?.tcenter_enabled?'Registrar actividad':'Pendiente de inscripción';
 if(!athlete){
  window.ttrailJoinNeeded=true;window.dispatchEvent(new Event('ttrail:join'));
  return;
 }
 const [, ,tc]=await Promise.all([
  renderScores(),
  athlete.role==='admin'?renderQueue():Promise.resolve(),
  athlete.tcenter_enabled?sb.from('ttrail_tc_entries').select('activity_date,kind,status').eq('athlete_id',user.id).order('activity_date',{ascending:false}).limit(30):null
 ]);
 if(version!==refreshVersion)return;
 if(tc&&!tc.error)$('ttrailMyEntries').innerHTML=(tc.data||[]).map(x=>'<div style="padding:8px 0;border-bottom:1px solid #eee">'+safe(x.activity_date)+' · '+safe(x.kind)+' · '+safe(x.status)+'</div>').join('')||'Sin actividades registradas';
}
$('ttrailSendOtp').onclick=async()=>{
 const email=$('ttrailEmail').value.trim();if(!email)return notify('Introduce tu email.');
 const {error}=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:$('newAccount').checked}});
 notify(error?error.message:'Comprueba tu correo. Introduce el código recibido.');if(!error)$('ttrailOtpWrap').hidden=false;
};
$('ttrailVerifyOtp').onclick=async()=>{
 const token=$('ttrailOtp').value.trim();
 if(!/^\d{6,10}$/.test(token))return notify('Introduce el código numérico completo recibido por correo.');
 const {error}=await sb.auth.verifyOtp({email:$('ttrailEmail').value.trim(),token,type:'email'});
 notify(error?error.message:'Sesión iniciada.');if(!error)await refresh();
};
$('ttrailSignOut').onclick=async()=>{
 const {error}=await sb.auth.signOut();
 notify(error?error.message:'Sesión cerrada.');
 if(!error)await refresh();
};
$('ttrailTcSubmit').onclick=async()=>{
 if(!current||!athlete?.tcenter_enabled)return notify('Necesitas una inscripción activa.');
 const kind=$('ttrailTcKind').value,date=$('ttrailTcDate').value;
 if(!date)return notify('Selecciona la fecha.');
 const payload={athlete_id:current.id,kind,activity_date:date,distance_km:$('ttrailTcKm').value?Number($('ttrailTcKm').value):null,elevation_m:$('ttrailTcElevation').value?Number($('ttrailTcElevation').value):null,evidence_url:$('ttrailTcEvidence').value.trim()||null};
 const button=$('ttrailTcSubmit');button.disabled=true;
 try{const file=$('ttrailTcFile').files[0];if(file&&payload.evidence_url)throw Error('Adjunta un archivo o un enlace, no ambos.');if(file)payload.evidence_url=await window.ttrailUploadEvidence(file,current.id);
 const {error}=await sb.from('ttrail_tc_entries').insert(payload);
 if(!error)$('ttrailTcFile').value='';
 notify(error?'No se ha registrado: '+error.message:'Actividad enviada a validación.');
 if(!error)await refresh();
 }catch(e){notify(e.message)}finally{button.disabled=false;}
};

const activityNames={TTR:'T-TRAIL',TR:'T-Run',TRK:'Track',ST:'Salida técnica',AE:'Animación',IBKT:'IBK Trail',OP:'Objetivo principal'};
window.ttrailRefreshScores=renderScores;
function resolveRanks(rows,draws){
 const orders=new Map(draws.filter(draw=>draw.current_result).map(draw=>[Number(draw.points),draw.drawn_order]));
 const sorted=[...rows].sort((a,b)=>{
  const difference=b.points-a.points;
  if(difference)return difference;
  const order=orders.get(Number(a.points));
  return order?order.indexOf(a.athlete_id)-order.indexOf(b.athlete_id):0;
 });
 let first=0;
 return sorted.map((row,index)=>{
  if(index===0||Number(sorted[index-1].points)!==Number(row.points))first=index;
  const resolved=orders.get(Number(row.points))?.includes(row.athlete_id);
  const tied=index>first||Number(sorted[index+1]?.points)===Number(row.points);
  return {...row,rank:(resolved?index:first)+1,pendingDraw:tied&&!resolved};
 });
}
const scoreLine=row=>'<div style="padding:10px;border-bottom:1px solid #eee">'+row.rank+'. '+safe(row.display_name)+' · <b>'+safe(row.points)+' puntos</b>'+(row.pendingDraw?' · empate pendiente de sorteo':'')+'</div>';
async function renderScores(){
 if(!window.ttrailCanAccessTcenter)return;
 const version=refreshVersion;
 const [annual,monthly,annualDraws]=await Promise.all([
  sb.from('ttrail_tc_annual').select('athlete_id,display_name,sex,points').eq('season',season).order('points',{ascending:false}),
  sb.from('ttrail_tc_scores').select('athlete_id,display_name,sex,month,kind,points').eq('season',season),
  sb.rpc('ttrail_tc_draw_audit',{p_season:season,p_month:0})
 ]);
 if(version!==refreshVersion)return;
 if(annual.error){$('ttrailAnnualScores').textContent='No se pudo consultar la clasificación anual.';return;}
 const rows=resolveRanks(annual.data||[],annualDraws.data||[]);
 $('ttrailAnnualScores').innerHTML=rows.length?rows.map(scoreLine).join(''):'Todavía no hay actividades validadas en 2027.';
 const own=rows.find(row=>row.athlete_id===current?.id);
 $('homeTcPoints').textContent=athlete?.tcenter_enabled?(own?.points||0):'—';
 $('homeTcenterRank').textContent=athlete?.tcenter_enabled&&own?'#'+own.rank:'—';
 if(monthly.error){$('ttrailMonthlyScores').textContent='No se pudo consultar la clasificación mensual.';return;}
 let paintVersion=0;
 const paint=async()=>{
  const request=++paintVersion;
  const month=Number($('tcMonth').value),sex=$('ttrailTcSexFilter').value,kind=$('ttrailTcActivityFilter').value;
  const official=sex==='all'&&kind==='all';
  const draws=official?await sb.rpc('ttrail_tc_draw_audit',{p_season:season,p_month:month}):null;
  if(version!==refreshVersion||request!==paintVersion)return;
  const scores=new Map();
  for(const row of monthly.data||[]){
   if(row.month!==month||(sex!=='all'&&row.sex!==sex)||(kind!=='all'&&row.kind!==kind))continue;
   const aggregate=scores.get(row.athlete_id)||{athlete_id:row.athlete_id,display_name:row.display_name,points:0};
   aggregate.points+=Number(row.points);
   scores.set(row.athlete_id,aggregate);
  }
  const ordered=resolveRanks([...scores.values()],draws?.data||[]);
  $('ttrailMonthlyScores').innerHTML=ordered.length?ordered.map(row=>scoreLine({...row,pendingDraw:official&&row.pendingDraw})).join(''):'Sin actividades aprobadas con estos filtros.';
 };
 ['tcMonth','ttrailTcSexFilter','ttrailTcActivityFilter'].forEach(id=>$(id).onchange=paint);
 await paint();
}
async function renderQueue(){
 const version=refreshVersion;
 const {data,error}=await sb.from('ttrail_tc_entries').select('id,athlete_id,activity_date,kind,distance_km,elevation_m,evidence_url,status').eq('status','pending').order('created_at',{ascending:true}).limit(100);
 if(version!==refreshVersion)return;
 if(error){$('ttrailReviewQueue').textContent=error.message;return;}
 const names=await sb.from('ttrail_athletes').select('id,display_name');
 if(version!==refreshVersion)return;
 const byId=new Map((names.data||[]).map(a=>[a.id,a.display_name]));
 $('ttrailReviewQueue').replaceChildren();
 if(!data?.length){$('ttrailReviewQueue').textContent='No hay actividades pendientes.';return;}
 for(const e of data){
  const box=document.createElement('div');box.style='padding:12px 0;border-bottom:1px solid #ddd';
  const info=document.createElement('div');info.textContent=(byId.get(e.athlete_id)||'Atleta')+' · '+e.activity_date+' · '+(activityNames[e.kind]||e.kind)+(e.kind==='TRK'?' · '+(e.distance_km||0)+' km / '+(e.elevation_m||0)+' m+':'');box.append(info);
  if(e.evidence_url&&/^https:\/\//i.test(e.evidence_url)){const a=document.createElement('a');a.href=e.evidence_url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Ver evidencia';box.append(a);}
  window.ttrailEvidenceButton(box,e.evidence_url);
  for(const [label,status] of [['Aprobar','approved'],['Rechazar','rejected']]){
   const b=document.createElement('button');b.className='btn '+(status==='approved'?'red':'light');b.textContent=label;b.style.margin='6px';
   b.onclick=async()=>{b.disabled=true;const {error}=await sb.from('ttrail_tc_entries').update({status,reviewed_by:current.id,reviewed_at:new Date().toISOString()}).eq('id',e.id).eq('status','pending');notify(error?error.message:'Actividad '+(status==='approved'?'aprobada':'rechazada'));if(!error)await Promise.all([renderQueue(),renderScores()]);else b.disabled=false;};
   box.append(b);
  }
  $('ttrailReviewQueue').append(box);
 }
}

sb.auth.onAuthStateChange(()=>{setTimeout(refresh,0)});
refresh();
})();