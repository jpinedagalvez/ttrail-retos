import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
const headers={'Access-Control-Allow-Origin':'https://jpinedagalvez.github.io','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply({error:'Método no permitido'},405);
 try{
 const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return reply({error:'Sesión requerida'},401);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await db.auth.getUser(token);
 if(authError||!user)return reply({error:'Sesión inválida'},401);
 const {data:actor,error:actorError}=await db.from('ttrail_athletes').select('role').eq('id',user.id).single();
 if(actorError||actor?.role!=='admin')return reply({error:'Acceso restringido'},403);
 const p=await req.json();
 if(p.action==='list'){
 const {data,error}=await db.from('ttrail_athletes').select('id,display_name,sex,season_size,tcenter_enabled,role').order('display_name');
 if(error)throw error;
 return reply({athletes:data});
 }
 if(p.action==='invite'){
 const {data:target,error:targetError}=await db.from('ttrail_athletes').select('id').eq('id',p.id).single();
 if(targetError||!target)return reply({error:'Atleta no encontrado'},404);
 const {data:{user:recipient},error:lookupError}=await db.auth.admin.getUserById(target.id);
 if(lookupError||!recipient?.email)return reply({error:'Cuenta sin email'},400);
 const mail=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {error}=await mail.auth.signInWithOtp({email:recipient.email,options:{shouldCreateUser:false}});
 if(error)return reply({error:'No se pudo enviar el código. Revisa el servicio de correo y sus límites.'},429);
 return reply({ok:true,message:'Código solicitado por correo. El atleta puede introducirlo en la web.'});
 }
 if(p.action!=='create'&&p.action!=='edit')return reply({error:'Acción inválida'},400);
 const name=typeof p.display_name==='string'?p.display_name.trim():'';
 if(name.length<2||name.length>120||!['H','M'].includes(p.sex)||!['XS','S','M'].includes(p.season_size)||typeof p.tcenter_enabled!=='boolean')return reply({error:'Datos inválidos'},400);
 const fields={display_name:name,sex:p.sex,season_size:p.season_size,tcenter_enabled:p.tcenter_enabled};
 if(p.action==='edit'){
 const {data,error}=await db.from('ttrail_athletes').update(fields).eq('id',p.id).select('id').single();
 if(error||!data)return reply({error:'No se pudo actualizar el atleta'},400);
 return reply({ok:true});
 }
 const email=typeof p.email==='string'?p.email.trim().toLowerCase():'';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return reply({error:'Email inválido'},400);
 const {data:created,error:createError}=await db.auth.admin.createUser({email,email_confirm:false});
 if(createError||!created.user)return reply({error:'No se pudo crear la cuenta. Si ya existe, utiliza el alta de cuenta existente.'},409);
 const {error:insertError}=await db.from('ttrail_athletes').insert({id:created.user.id,...fields,role:'athlete'});
 if(insertError){return reply({error:'Cuenta creada, perfil pendiente. Recupera el alta mediante cuenta existente.'},500);}
 return reply({ok:true,message:'Cuenta preparada. El atleta puede solicitar su código desde la web.'});
 }catch{return reply({error:'Error interno de administración'},500);}
});