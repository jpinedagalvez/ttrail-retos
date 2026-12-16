(function(){
'use strict';
const db=window.ttrailDb;
if(!db)return;
const el=id=>document.getElementById(id);
const file=el('censusFile'),status=el('censusStatus'),save=el('censusConfirm'),list=el('censusList');
let version=0,preview=null;
function reset(){
 version++;
 preview=null;
 save.disabled=true;
 status.textContent='';
 list.replaceChildren();
}
async function rpc(name,args){
 const {data,error}=await db.rpc(name,args);
 if(error)throw new Error(error.message);
 return data;
}
async function readCensus(input){
 if(!input||!/[.](csv|xlsx)$/i.test(input.name))throw Error('Selecciona un CSV o XLSX.');
 if(input.size>1024*1024)throw Error('El archivo supera 1 MB.');
 if(!window.XLSX)throw Error('No se pudo cargar el lector de archivos.');
 const csv=/[.]csv$/i.test(input.name);
 const book=csv?XLSX.read((await input.text()).replace(/^\uFEFF/,''),{type:'string',raw:true}):
  XLSX.read(await input.arrayBuffer(),{type:'array',sheetRows:1002});
 if(book.SheetNames.length!==1)throw Error('Usa un archivo con una única hoja.');
 const sheet=book.Sheets[book.SheetNames[0]];
 if(!sheet?.['!ref'])throw Error('Archivo vacío.');
 const range=XLSX.utils.decode_range(sheet['!ref']);
 if(range.e.r>1000||range.e.c>50||range.s.r!==0)throw Error('Máximo de 1.000 filas de datos y 51 columnas.');
 const rows=XLSX.utils.sheet_to_json(sheet,{header:1,blankrows:true,defval:''});
 const headers=rows.shift().map(x=>String(x).trim().toLowerCase());
 const columns=headers.flatMap((x,i)=>['email','correo','e-mail','correo electrónico'].includes(x)?[i]:[]);
 if(columns.length!==1)throw Error('Incluye una única columna llamada email.');
 const col=columns[0],emails=[],seen=new Set(),errors=[];
 rows.forEach((row,i)=>{
  if(!row.some(x=>String(x).trim()))return;
  const email=String(row[col]).trim().toLowerCase();
  const cell=sheet[XLSX.utils.encode_cell({r:i+1,c:col+range.s.c})];
  if(cell?.f||email.length>254||!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email))errors.push('Fila '+(i+2)+' con correo inválido');
  else if(seen.has(email))errors.push('Fila '+(i+2)+' duplicada');
  else {emails.push(email);seen.add(email);}
 });
 if(errors.length)throw Error(errors.slice(0,8).join(' · ')+(errors.length>8?' y '+(errors.length-8)+' errores más':''));
 if(!emails.length)throw Error('El archivo no contiene correos.');
 return emails;
}
file.onchange=reset;
el('censusPreview').onclick=async()=>{
 reset();
 const v=version;
 try{
  const emails=await readCensus(file.files[0]);
  if(v!==version)return;
  const rows=await rpc('ttrail_admin_census',{p_emails:emails,p_confirm:false});
  if(v!==version)return;
  const additions=rows.filter(r=>r.state==='new').map(r=>r.email);
  status.textContent=additions.length+' nuevos · '+(rows.length-additions.length)+' ya registrados o autorizados.';
  for(const row of rows){
   const li=document.createElement('li');
   li.textContent=row.email+' · '+({new:'Nuevo',member:'Perfil existente',listed:'Ya autorizado'}[row.state]);
   list.append(li);
  }
  preview=additions;
  save.disabled=!additions.length;
 }catch(e){if(v===version)status.textContent=e.message;}
};
save.onclick=async()=>{
 if(!preview?.length||!confirm('¿Autorizar '+preview.length+' correos para el alta de atletas? No se enviarán invitaciones.'))return;
 const v=version;
 save.disabled=true;
 try{
  const rows=await rpc('ttrail_admin_census',{p_emails:preview,p_confirm:true});
  if(v!==version)return;
  reset();file.value='';
  window.ttrailDashboardRefresh?.();
  status.textContent= 'Correos autorizados: '+rows.filter(r=>r.state==='added').length+'. Los perfiles existentes se conservan.';
 }catch(e){if(v===version){reset();status.textContent=e.message;}}
};
let requestVersion=0,joinVersion=0;
const requests=el('joinRequests'),requestStatus=el('requestsStatus');
async function loadRequests(){
 const v=++requestVersion;
 requests.replaceChildren();
 requestStatus.textContent='Consultando solicitudes…';
 try{
  const rows=await rpc('ttrail_admin_requests',{});
  if(v!==requestVersion)return;
  requestStatus.textContent=rows.length?'Solicitudes pendientes en esta página: '+rows.length:'Sin solicitudes pendientes.';
  for(const row of rows){
   const item=document.createElement('div'),label=document.createElement('span');
   label.textContent=[row.display_name,row.sex,row.email,new Date(row.requested_at).toLocaleDateString('es-ES')].join(' · ');
   item.append(label);
   for(const approve of [true,false]){
    const button=document.createElement('button');
    button.type='button';
    button.className=approve?'btn dark':'btn light';
    button.textContent=approve?'Aprobar':'Rechazar';
    button.onclick=async()=>{
     if(!confirm('¿'+button.textContent+' la solicitud de '+row.email+'?'))return;
     item.querySelectorAll('button').forEach(b=>b.disabled=true);
     try{
      await rpc('ttrail_admin_decide',{p_id:row.id,p_approve:approve});
      if(v!==requestVersion)return;
      await loadRequests();
      if(approve)await window.ttrailWorkspaceRefresh();
      else window.ttrailDashboardRefresh?.();
     }catch(e){if(v===requestVersion)requestStatus.textContent=e.message+' Actualiza la lista.';}
    };
    item.append(button);
   }
   requests.append(item);
  }
 }catch(e){if(v===requestVersion)requestStatus.textContent=e.message;}
}
el('requestsRefresh').onclick=loadRequests;
document.querySelector('[data-admin-tab=atletas]').addEventListener('click',loadRequests);
const form=el('joinForm'),message=el('joinStatus'),refresh=el('joinRefresh');
async function enrol(args={}){
 const v=++joinVersion;
 el('joinBox').hidden=false;
 form.hidden=refresh.hidden=true;
 message.textContent='Comprobando tu solicitud…';
 try{
  const state=await rpc('ttrail_enrol',args);
  if(v!==joinVersion)return;
  if(state==='active'){location.reload();return;}
  if(state==='pending')message.textContent='Tu solicitud está pendiente de revisión por el club.';
  else if(state==='rejected')message.textContent='El club no ha aprobado tu alta. Contacta con el equipo de TTRAIL.';
  else if(state==='form')message.textContent='Correo verificado. Completa tu perfil de atleta.';
  else throw Error('No se pudo consultar el estado.');
  form.hidden=state!=='form';
  refresh.hidden=!form.hidden;
 }catch(e){if(v===joinVersion){message.textContent=e.message;refresh.hidden=false;}}
}
window.addEventListener('ttrail:join',()=>enrol());
if(window.ttrailJoinNeeded)enrol();
refresh.onclick=()=>enrol();
form.onsubmit=e=>{
 e.preventDefault();
 const name=form.elements.display_name.value.trim();
 if(name.length<2){message.textContent='Indica tu nombre y apellidos.';return;}
 enrol({p_name:name,p_sex:form.elements.sex.value});
};
db.auth.onAuthStateChange(event=>{
 if(!['SIGNED_OUT','SIGNED_IN'].includes(event))return;
 reset();file.value='';requests.replaceChildren();requestStatus.textContent='';
 requestVersion++;joinVersion++;form.reset();message.textContent='';el('joinBox').hidden=true;
});
})();
