const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const migration = file => readFileSync(join(__dirname, '../supabase/migrations', file), 'utf8');

test('Retos calcula puntuaciones, empates y rachas antes de paginar', async () => {
 const db = new PGlite();
 try {
  await db.exec(`
   create role anon;
   create role authenticated;
   create schema auth;
   create function auth.uid() returns uuid language sql stable as
    'select nullif(current_setting(''fixture.uid'', true), '''')::uuid';
   grant usage on schema auth to anon, authenticated;
   create function ttrail_is_admin() returns boolean language sql stable as
    'select coalesce(auth.uid() = md5(''athlete5'')::uuid, false)';
   create table ttrail_athletes(id uuid primary key, display_name text, sex text, season_size text);
   create table ttrail_challenges(id uuid primary key, season integer, month integer, metric text, published_at timestamptz);
   create table ttrail_challenge_entries(athlete_id uuid, challenge_id uuid, mark numeric, status text);
   insert into ttrail_athletes
   select md5('athlete'||i)::uuid, 'Fixture '||i, 'H', case when i <= 4 then 'XS' else 'S' end
   from generate_series(1,270) i;
   insert into ttrail_challenges
   select md5('challenge'||i)::uuid, 2027, i, 'Tiempo', now() - interval '1 minute'
   from generate_series(1,12) i;
   insert into ttrail_challenges values(md5('future')::uuid, 2028, 1, 'Distancia', now() + interval '1 day');
   insert into ttrail_challenge_entries
   select md5('athlete'||a)::uuid, md5('challenge'||m)::uuid, a, 'approved'
   from generate_series(1,270) a cross join generate_series(1,12) m
   where a >= 4 or (a = 1 and m <= 6) or (a in (2,3) and m <= 3);
   update ttrail_challenge_entries set mark=1 where athlete_id in (md5('athlete2')::uuid,md5('athlete3')::uuid);
   insert into ttrail_challenge_entries values
    (md5('athlete2')::uuid, md5('challenge5')::uuid, 1, 'approved'),
    (md5('athlete2')::uuid, md5('challenge6')::uuid, 1, 'pending'),
    (md5('athlete4')::uuid, md5('future')::uuid, 1, 'approved');
  `);
  await db.exec(migration('20261202000100_ttrail_retos_rankings.sql'));
  await db.exec("update ttrail_athletes set season_size='M' where id=md5('athlete1')::uuid");
  await db.exec(`
   grant select on ttrail_challenges, ttrail_challenge_entries to authenticated, anon;
   grant insert on ttrail_challenge_entries to authenticated;
   create policy fixture_catalog on ttrail_challenges for select using (true);
   create policy fixture_marks on ttrail_challenge_entries for select using (true);
   create policy fixture_submit on ttrail_challenge_entries for insert with check (true);
  `);
  await db.exec(migration('20261202000200_ttrail_retos_visibility.sql'));
  await db.exec(`
   alter table ttrail_challenge_entries add reviewed_at timestamptz, add reviewed_by uuid;
   create table ttrail_tc_entries (like ttrail_challenge_entries);
   grant update on ttrail_challenge_entries to authenticated;
   create policy fixture_update on ttrail_challenge_entries for update using (true);
  `);
  await db.exec(migration('20261202000600_ttrail_review_and_publication.sql'));
  await db.exec(readFileSync(join(__dirname,'../sql/ttrail_admin_import_marks.sql'),'utf8'));
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from ttrail_retos_annual(2027)'), /permission denied/);
  await db.exec('set role authenticated');
  assert.equal((await db.query('select * from ttrail_retos_annual(2027)')).rows.length, 0);
  await db.exec("select set_config('fixture.uid', md5('athlete1')::uuid::text, false)");
  assert.equal((await db.query("select * from ttrail_retos_monthly(md5('future')::uuid)")).rows.length, 0);
  assert.equal((await db.query("select * from ttrail_retos_monthly(md5('challenge1')::uuid,250) where season_size='XS' and category_rank=1")).rows.length, 3);
  const first = (await db.query('select * from ttrail_retos_annual(2027)')).rows;
  const second = (await db.query('select * from ttrail_retos_annual(2027,250)')).rows;
  assert.equal(first.length,250);
  assert.equal(new Set([...first,...second].map(r=>r.athlete_id)).size,270);
  const score = i => [...first,...second].find(r=>r.display_name==='Fixture '+i);
  assert.equal(score(1).points,64);
  assert.equal(score(1).season_size,'XS');
  assert.equal(score(3).points,32);
  assert.equal(score(8).points,68);
  assert.equal(score(8).recognition,'Oro');
  assert.equal(score(1).recognition,'Bronce');
  assert.equal(score(2).best_streak,3);
  assert.equal(score(2).streak_points,2);
  assert.equal(score(270).category_rank,4);

  const future = "where challenge_id = md5('future')::uuid";
  assert.equal((await db.query("select * from ttrail_challenges where id = md5('future')::uuid")).rows.length, 0);
  assert.equal((await db.query('select * from ttrail_challenge_entries '+future)).rows.length, 0);
  const ownMark = "insert into ttrail_challenge_entries(athlete_id,challenge_id,mark,status) values (auth.uid(), md5($1)::uuid, 1, $2)";
  await assert.rejects(db.query(ownMark,['future','pending']), /row-level security/);
  await assert.rejects(db.query(ownMark,['challenge7','approved']), /row-level security/);
  await db.query(ownMark,['challenge7','pending']);
  await assert.rejects(db.query(ownMark,['challenge7','pending']), {code:'23505'});
  const pending=" where athlete_id=md5('athlete1')::uuid and challenge_id=md5('challenge7')::uuid";
  await assert.rejects(db.exec("update ttrail_challenge_entries set status='approved'"+pending),/Solo administración/);
  await db.exec("select set_config('fixture.uid', md5('athlete5')::uuid::text, false)");
  assert.equal((await db.query("select * from ttrail_challenges where id = md5('future')::uuid")).rows.length, 1);
  await assert.rejects(db.exec("update ttrail_challenge_entries set status='approved',mark=2"+pending),/no puede modificar/);
  const review = await db.query("update ttrail_challenge_entries set status='approved'"+pending+" returning reviewed_at, reviewed_by");
  assert.ok(review.rows[0].reviewed_at);
  await assert.rejects(db.exec("update ttrail_challenge_entries set status='rejected'"+pending),/solicitud pendiente/);
  const importSql = `select ttrail_admin_import_marks(jsonb_build_array(
   jsonb_build_object('athlete_id',md5('athlete1')::uuid,'challenge_id',md5('challenge8')::uuid,'mark',10),
   jsonb_build_object('athlete_id',md5('athlete1')::uuid,'challenge_id',md5($1)::uuid,'mark',12)
  )) as imported`;
  await assert.rejects(db.query(importSql,['challenge8']),/Duplicados en el archivo/);
  assert.equal((await db.query(importSql,['challenge9'])).rows[0].imported,2);
  await assert.rejects(db.query(importSql,['challenge10']),/Ya existe una marca/);
  assert.equal((await db.query("select * from ttrail_challenge_entries where athlete_id=md5('athlete1')::uuid and challenge_id=md5('challenge10')::uuid")).rows.length,0);
  await db.exec('reset role; set time zone UTC');
  const published = await db.query("insert into ttrail_challenges(id,season,month) values(md5('scheduled')::uuid,2027,4) returning published_at::text as date");
  assert.equal(published.rows[0].date, '2027-03-31 22:00:00+00');
 } finally {
  await db.close();
 }
});

test('T-Center valida rol, calendario, plazo, semana y propiedad de evidencias', async () => {
 const db = new PGlite();
 try {
  await db.exec(`
   create schema auth;
   create schema storage;
   create schema ttrail_internal;
   create function auth.uid() returns uuid language sql stable as
    'select md5(current_setting(''fixture.actor'', true))::uuid';
   create table ttrail_athletes(id uuid primary key, role text, tcenter_enabled boolean);
   insert into ttrail_athletes values
    (md5('athlete')::uuid,'athlete',true),
    (md5('other')::uuid,'athlete',true),
    (md5('coach')::uuid,'coach',false),
    (md5('inactive')::uuid,'athlete',false);
   create role anon;
   create role authenticated;
   create function ttrail_is_admin() returns boolean language sql stable as
    'select auth.uid() = md5(''admin'')::uuid';
   insert into ttrail_athletes values (md5('admin')::uuid,'admin',false);
   create table ttrail_tc_annual(season int, athlete_id uuid, points numeric);
   create table ttrail_tc_scores(season int, month int, athlete_id uuid, points numeric);
   insert into ttrail_tc_annual values (2024,md5('athlete')::uuid,5),(2024,md5('other')::uuid,5);
   insert into ttrail_tc_scores values (2024,1,md5('athlete')::uuid,5),(2024,1,md5('other')::uuid,5);
   create table ttrail_events(id uuid primary key, official boolean, kind text, event_date date);
   create table ttrail_tc_entries(
    athlete_id uuid, kind text, activity_date date, status text default 'pending',
    submitted_by uuid, reviewed_at timestamptz, reviewed_by uuid,
    distance_km numeric, elevation_m numeric, event_id uuid, evidence_url text
   );
   create table ttrail_challenge_entries(athlete_id uuid, evidence_url text);
   create table storage.buckets(id text, public boolean, file_size_limit int);
   insert into storage.buckets values ('ttrail-evidence', true, null);
   create table storage.objects(bucket_id text, name text, created_at timestamptz default now());
  `);
  await db.exec(migration('20261202000300_ttrail_tc_submissions.sql'));
  await db.exec(migration('20261202000400_ttrail_evidence_ownership.sql'));
  await db.exec(migration('20261202000500_ttrail_tc_draws.sql'));
  assert.deepEqual((await db.query('select public,file_size_limit from storage.buckets')).rows,[{public:false,file_size_limit:10485760}]);
  await db.exec("set time zone 'UTC'");
  for (const [day, expected] of [['2027-01-03','2027-01-04 23:00:00+00'],['2027-03-28','2027-03-29 22:00:00+00'],['2027-10-31','2027-11-01 23:00:00+00']]) {
   const result = await db.query('select ttrail_internal.tc_registration_deadline($1::date)::text as cutoff',[day]);
   assert.equal(result.rows[0].cutoff,expected);
  }
  const monday = "date_trunc('week',now() at time zone 'Europe/Madrid')::date";
  const submit = (athlete, kind, day=monday, distance='null', elevation='null', event='null') =>
   db.query(`insert into ttrail_tc_entries(athlete_id,kind,activity_date,distance_km,elevation_m,event_id)
    values(md5($1)::uuid,$2,${day},${distance},${elevation},${event}) returning status,submitted_by`,[athlete,kind]);
  await db.exec("set fixture.actor = 'athlete'");
  await assert.rejects(submit('other','TTR'),/para otro atleta/);
  await assert.rejects(submit('athlete','TTR',monday+'-14'),/fuera del plazo/);
  await assert.rejects(submit('athlete','TR'),/martes y jueves/);
  await assert.rejects(submit('athlete','TRK',monday,'9','499'),/10 km o 500/);
  assert.equal((await submit('athlete','TRK',monday,'2','500')).rows[0].status,'pending');
  await assert.rejects(submit('athlete','TRK',monday,'10','0'),{code:'23505'});
  await assert.rejects(submit('athlete','ST'),/evento oficial/);
  await db.exec(`insert into ttrail_events values(md5('event')::uuid,true,'ST',${monday})`);
  await submit('athlete','ST',monday,'null','null',"md5('event')::uuid");
  await db.exec("set fixture.actor = 'coach'");
  await assert.rejects(submit('inactive','TTR'),/inscripción activa/);
  await assert.rejects(submit('other','TRK',monday,'10','0'),/para otro atleta/);
  await submit('other','TTR');
  const path = "md5('athlete')::uuid::text || '/' || md5('png')::uuid::text || '.png'";
  const reference = "'private:' || " + path;
  await assert.rejects(db.exec(`insert into ttrail_challenge_entries values(md5('athlete')::uuid,${reference})`),/no pertenece/);
  await db.exec(`insert into storage.objects(bucket_id,name) values('ttrail-evidence',${path})`);
  await assert.rejects(db.exec(`insert into ttrail_challenge_entries values(md5('other')::uuid,${reference})`),/no pertenece/);
  await db.exec(`insert into ttrail_challenge_entries values(md5('athlete')::uuid,${reference})`);
  await db.exec("insert into storage.objects values ('ttrail-evidence','unused',now()-interval '2 days')");
  await db.exec("update storage.objects set created_at=now()-interval '2 days'");
  await db.exec("set role authenticated; set fixture.actor = 'coach'");
  assert.equal((await db.query('select * from ttrail_evidence_orphans()')).rows.length,0);
  await assert.rejects(db.query('select ttrail_tc_conduct_draw(2024,0,5)'),/Solo administración/);
  await db.exec("set fixture.actor = 'admin'");
  assert.deepEqual((await db.query('select object_name from ttrail_evidence_orphans()')).rows,[{object_name:'unused'}]);
  await assert.rejects(db.query('select ttrail_tc_conduct_draw(2099,0,5)'),/aún está abierto/);
  const conduct = async month => (await db.query('select ttrail_tc_conduct_draw(2024,$1,5) as order', [month])).rows[0].order;
  const drawn = await conduct(0);
  assert.equal(new Set(drawn).size,2);
  assert.deepEqual(await conduct(0),drawn);
  assert.equal((await conduct(1)).length,2);
  await db.exec("set fixture.actor = 'inactive'");
  assert.equal((await db.query('select * from ttrail_tc_draw_audit(2024,0)')).rows.length,0);
  await db.exec("reset role; update ttrail_tc_annual set points=6 where athlete_id=md5('other')::uuid");
  await db.exec("set role authenticated; set fixture.actor = 'athlete'");
  const audit=(await db.query('select * from ttrail_tc_draw_audit(2024,0)')).rows;
  assert.equal(audit.length,1);
  assert.equal(audit[0].current_result,false);
  assert.deepEqual(audit[0].drawn_order,drawn);
 } finally {
  await db.close();
 }
});
