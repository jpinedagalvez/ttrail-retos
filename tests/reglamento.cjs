const {PGlite}=require('@electric-sql/pglite');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const dir=__dirname+'/../supabase/migrations/';
test('Reglamento 2027 · calendario, puntos, permisos y lotes',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const rows=async(sql,args)=>(await db.query(sql,args)).rows;
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth;
 grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$
 select md5(current_setting('fixture.uid'))::uuid $$;
 create function ttrail_is_admin() returns boolean language sql stable as $$
 select auth.uid()=md5('admin')::uuid $$;
 create table ttrail_athletes(id uuid primary key,display_name text,sex text,season_size text not null);
 create table ttrail_challenges(id uuid primary key,season int,month int,metric text,title text,description text,published_at timestamptz);
 create table ttrail_challenge_entries(athlete_id uuid,challenge_id uuid,mark numeric,status text,reviewed_by uuid,reviewed_at timestamptz);
 create table ttrail_tc_entries(like ttrail_challenge_entries);
 grant select,insert,update on ttrail_challenge_entries,ttrail_challenges to authenticated;
 create policy catalog on ttrail_challenges using(true);
 create policy entries on ttrail_challenge_entries using(true);
 set fixture.uid='1';
 `);
 const migrate=prefix=>db.exec(fs.readFileSync(dir+fs.readdirSync(dir).find(f=>f.startsWith(prefix)),'utf8'));
 for(const n of ['020001','020002','020006','040001','040001'])await migrate('202612'+n);
 await migrate('202612160004');
 const profile=async()=> (await rows('select ttrail_my_season_2027() as p'))[0].p;
 const seed=process.env.TTRAIL_SEED ? fs.readFileSync(process.env.TTRAIL_SEED,'utf8') : `
 select ttrail_internal.seed_retos_2027(jsonb_agg(jsonb_build_object(
 'month',i,'title','Prueba '||i,'description','Prueba',
 'metric',(array['Tiempo','Distancia','Participantes','Desnivel +'])[1+i%4])))
 from generate_series(1,12)i;`;
 await db.exec(seed);
 const original=await rows('select id from ttrail_challenges order by month');
 await db.exec(seed);
 assert.deepEqual(await rows('select id from ttrail_challenges order by month'),original);
 assert.equal((await rows("select * from ttrail_challenges where published_at=make_date(2027,month,1)::timestamp at time zone 'Europe/Madrid'")).length,12);
 await db.exec(`
 insert into ttrail_athletes(id,display_name,sex)
 select md5(i::text)::uuid,i::text,case when i=7 then 'M' else 'H' end from generate_series(1,9)i;
 alter table ttrail_challenges disable trigger ttrail_set_reto_publication;
 update ttrail_challenges set published_at=now()+interval '1 day';
 set role authenticated;`);
 await assert.rejects(db.exec("insert into ttrail_challenge_entries(status) values('approved')"),/permission denied/);
 assert.equal((await rows('select * from ttrail_challenges')).length,0);
 await db.exec(`reset role; update ttrail_challenges set published_at=now()-interval '1 day';
 alter table ttrail_challenges enable trigger ttrail_set_reto_publication;
 set role authenticated;`);
 assert.equal((await profile()).rank,null);
 assert.deepEqual((await profile()).history,[]);
 await db.exec("set fixture.uid='unknown'");
 await assert.rejects(profile(),/Acceso denegado/);
 await db.exec("set fixture.uid='1'");
 const catalog=await rows("select * from ttrail_challenges order by month");
 const ids=(await rows("select md5(i::text)::uuid id from generate_series(1,9)i")).map(a=>a.id);
 const mark=(a,m,value)=>({athlete_id:ids[a-1],challenge_id:catalog[m-1].id,mark:value});
 const send=async(batch,confirm=true)=>(await rows("select ttrail_admin_import_marks($1,'csv',$2) result",[JSON.stringify(batch),confirm]))[0].result;
 const annual=async a=>(await rows('select * from ttrail_retos_annual(2027) where athlete_id=$1',[ids[a-1]]))[0];
 const social=catalog.find(c=>c.metric==='Participantes').month;
 const high=catalog.find(c=>c.metric==='Distancia').month;
 const one=mark(1,high,1000);
 await assert.rejects(send([one]),/autorizado/);
 await db.exec("set fixture.uid='admin'");
 await db.exec("reset role; alter table ttrail_challenges disable trigger ttrail_set_reto_publication; update ttrail_challenges set published_at=now()+interval '1 day'; set role authenticated");
 await assert.rejects(send([one]),/inválidos/);
 await db.exec("reset role; update ttrail_challenges set published_at=now()-interval '1 day'; alter table ttrail_challenges enable trigger ttrail_set_reto_publication; set role authenticated");
 await assert.rejects(send([one,one]),/Duplicados/);
 await assert.rejects(send([one,mark(2,social,1.5)]),/inválidos/);
 assert.equal((await rows('select * from ttrail_challenge_entries')).length,0);
 for(let m=1;m<=12;m++){
  const batch=[1,2,3,4].map(a=>mark(a,m,catalog[m-1].metric!=='Tiempo'?10-a:a));
  if([1,2,4,5].includes(m))batch.push(mark(5,m,catalog[m-1].metric==='Tiempo'?6:1));
  await send(batch);
  await db.exec("set fixture.uid='1'");
  if([1,3,6,12].includes(m)){
   assert.equal((await annual(1)).points,({1:10,3:32,6:64,12:148})[m]);
   assert.equal((await annual(4)).points,({1:5,3:17,6:34,12:88})[m]);
  }
  await db.exec("set fixture.uid='admin'");
 }
 await db.exec("set fixture.uid='1'");
 const leader=await profile();
 assert.equal(leader.points,148);
 assert.equal(leader.podiums,12);
 assert.equal(leader.next_gap,null);
 assert.equal(leader.history[2].total,32);
 assert.equal(leader.history[11].gained,32);
 assert.deepEqual(leader.breakdown,[60,60,8,20]);
 await db.exec("set fixture.uid='5'");
 const split=await profile();
 assert.deepEqual(split.history.map(m=>m.month),[1,2,4,5]);
 assert.equal(split.best,2);
 assert.equal(split.next_gap,68);
 assert.equal(split.podium_gap,80);
 assert.equal(split.podiums,0);
 assert.equal(split.points,20);
 // Cambiar sólo el reloj en la base efímera. Mayo cuenta mientras junio siga abierto.
 const source=fs.readFileSync(dir+'20261216000400_perfil_2027.sql','utf8');
 for(const [date,expected] of [['2027-06-30',2],['2027-07-01',0]]){
  await db.exec("reset role;drop function public.ttrail_my_season_2027();");
  await db.exec(source.replace("(now() at time zone 'Europe/Madrid')::date","date '"+date+"'"));
  await db.exec('set role authenticated');
  assert.equal((await profile()).streak,expected);
 }
 await db.exec("reset role;drop function public.ttrail_my_season_2027();");
 await migrate('202612160004');
 await db.exec('set role authenticated');
 await db.exec("set fixture.uid='1'");
 assert.equal((await annual(5)).points,20);
 assert.equal((await annual(1)).annual_bonus,20);
 assert.equal((await annual(1)).streak_points,8);
 assert.equal((await annual(1)).participation_points,60);
 assert.equal('season_size' in await annual(1),false);
 assert.equal((await annual(3)).podium_points,12);
 await db.exec("set fixture.uid='admin'");
 for(const a of [6,8,7]){
  await send([mark(a,high,9)]);
  await db.exec("set fixture.uid='1'");
  await db.exec("set fixture.uid='"+a+"'");
  const tied=await profile();
  assert.equal(tied.history[0].category_rank,1);
  assert.equal(tied.history[0].gained,10);
  if(a===7)assert.equal(tied.next_gap,null);
  await db.exec("set fixture.uid='1'");
  assert.equal((await annual(a)).points,10);
  assert.equal((await annual(2)).points,a===6?122:121);
  await db.exec("set fixture.uid='admin'");
 }
 await assert.rejects(send([mark(1,high,9)]),/duplicada/);
 const preview=await send([one],false);
 assert.equal(preview[0].expected,9);
 await assert.rejects(send([one]),/modificada/);
 await send(preview);
 await assert.rejects(send([{...preview[0],mark:1010}]),/modificada/);
 assert.equal((await rows("update ttrail_challenge_entries set mark=5 returning *")).length,0);
 await db.exec('reset role');
 assert.equal((await rows("select * from ttrail_internal.mark_history where previous_mark=9 and new_mark=1000 and actor=md5('admin')::uuid and source='csv'")).length,1);

 await db.exec(`
  alter table ttrail_athletes add column role text,add column tcenter_enabled boolean;
  create table auth.users(id uuid,email text,deleted_at timestamptz);
  insert into auth.users values(md5('linked')::uuid,'link@example.test',null);
 `);
 await migrate('202612160001');
 await db.exec("set role authenticated;set fixture.uid='admin'");
 const link="select ttrail_admin_save_athlete(null,'LINK@example.test','Alta','H',false,'coach')";
 await db.exec(link);
 await assert.rejects(db.exec(link),/ya registrado/);
 await db.exec("select ttrail_admin_save_athlete(md5('linked')::uuid,null,'Editado','M',true,'admin')");
 await db.exec('reset role');
 assert.deepEqual(await rows("select display_name,role,tcenter_enabled from ttrail_athletes where id=md5('linked')::uuid"),
  [{display_name:'Editado',role:'admin',tcenter_enabled:true}]);
 await db.exec('set role authenticated');
 for(const [i,source] of ['manual','csv','excel','ia'].entries()){
  const batch=[{...one,expected:1000+i,mark:1001+i}];
  await rows('select ttrail_admin_import_marks($1,$2,true)',[JSON.stringify(batch),source]);
  const history=await rows('select * from ttrail_admin_mark_history(0)');
  assert.ok(history.some(r=>r.source===source&&Number(r.previous_mark)===1000+i&&Number(r.new_mark)===1001+i&&r.batch));
 }
 await db.exec("set fixture.uid='1'");
 await assert.rejects(db.exec(link),/Acceso no autorizado/);
 await assert.rejects(db.exec('select * from ttrail_admin_mark_history(0)'),/Acceso no autorizado/);
});
