begin;
alter table public.ttrail_athletes alter column season_size drop not null;
alter table ttrail_internal.retos_season_categories alter column season_size drop not null;

create unique index if not exists ttrail_month_2027 on public.ttrail_challenges(season,month) where season=2027;
-- Official seed is supplied privately to avoid publishing future challenges on GitHub Pages.
-- Load from a private SQL session only. Never send the full schedule to Pages.
create or replace function ttrail_internal.seed_retos_2027(calendar jsonb)
returns void language plpgsql set search_path='' as $$
begin
 if jsonb_typeof(calendar) is distinct from 'array' or jsonb_array_length(calendar)<>12
    or (select count(distinct month) from jsonb_to_recordset(calendar)
        v(month int,title text,metric text,description text)
        where month between 1 and 12 and length(trim(title))>0 and length(trim(description))>0
        and metric in ('Tiempo','Distancia','Participantes','Desnivel +'))<>12
 then raise exception 'Se requieren doce meses distintos con título, métrica y descripción'; end if;

 lock table public.ttrail_challenges, public.ttrail_challenge_entries in share row exclusive mode;
 if exists(select from jsonb_to_recordset(calendar) v(month int,title text,metric text)
    join public.ttrail_challenges c on c.season=2027 and c.month=v.month
    join public.ttrail_challenge_entries e on e.challenge_id=c.id
    where (c.title,c.metric) is distinct from (v.title,v.metric))
 then raise exception 'Hay resultados previos para un reto distinto. Revisar antes de continuar'; end if;

 insert into public.ttrail_challenges(id,season,month,title,metric,description,published_at)
 select gen_random_uuid(),2027,month,title,metric,description,
        make_date(2027,month,1)::timestamp at time zone 'Europe/Madrid'
 from jsonb_to_recordset(calendar) v(month int,title text,metric text,description text)
 on conflict (season,month) where season=2027 do update
 set title=excluded.title,metric=excluded.metric,description=excluded.description,published_at=excluded.published_at;
end $$;
revoke all on function ttrail_internal.seed_retos_2027(jsonb) from public,anon,authenticated;

drop function if exists public.ttrail_retos_monthly(uuid,integer), public.ttrail_retos_annual(integer,integer);
drop view if exists ttrail_internal.retos_annual;
drop view if exists ttrail_internal.retos_monthly;
drop function if exists public.ttrail_admin_register_existing_user(text,text,text,text,boolean,text);
create or replace function public.ttrail_admin_register_existing_user(
 p_email text,p_name text,p_sex text,p_tcenter boolean,p_role text)
returns boolean language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if auth.uid() is null or public.ttrail_is_admin() is not true then raise exception 'Acceso no autorizado'; end if;
 if p_name is null or length(trim(p_name))<2 or p_sex is null or p_sex not in ('H','M')
    or p_role is null or p_role not in ('athlete','coach','admin')
 then raise exception 'Datos de atleta no válidos'; end if;
 select id into target from auth.users where lower(email)=lower(trim(p_email));
 if target is null then return false; end if;
 insert into public.ttrail_athletes(id,display_name,sex,tcenter_enabled,role)
 values(target,trim(p_name),p_sex,p_tcenter,p_role)
 on conflict(id) do update set display_name=excluded.display_name,
 sex=excluded.sex,tcenter_enabled=excluded.tcenter_enabled,role=excluded.role;
 return true;
end $$;
revoke all on function public.ttrail_admin_register_existing_user(text,text,text,boolean,text) from public,anon;
grant execute on function public.ttrail_admin_register_existing_user(text,text,text,boolean,text) to authenticated;

create or replace function ttrail_internal.assign_retos_category()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into ttrail_internal.retos_season_categories(season, athlete_id, sex)
  select c.season, a.id, a.sex::text
  from public.ttrail_challenges c cross join public.ttrail_athletes a
  where c.id = new.challenge_id and a.id = new.athlete_id
    and a.sex in ('H', 'M')
  on conflict (season, athlete_id) do nothing;
  if not exists (
    select 1 from ttrail_internal.retos_season_categories s
    join public.ttrail_challenges c on c.season = s.season
    where c.id = new.challenge_id and s.athlete_id = new.athlete_id
  ) then raise exception 'Se requiere una categoría de temporada para registrar la marca'; end if;
  return new;
end $$;

create or replace view ttrail_internal.retos_monthly as
select c.id as challenge_id, c.season, c.month, a.id as athlete_id,
       a.display_name, s.sex, e.mark,
       rank() over (
         partition by c.id, s.sex
         order by case when c.metric ~* 'vam|desnivel|distancia|participantes' then -e.mark else e.mark end
       ) as category_rank
from public.ttrail_challenge_entries e
join public.ttrail_challenges c on c.id = e.challenge_id
join public.ttrail_athletes a on a.id = e.athlete_id
join ttrail_internal.retos_season_categories s on s.season = c.season and s.athlete_id = a.id
where e.status = 'approved' and c.published_at <= now()
  and e.mark > 0 and e.mark::text not in ('NaN', 'Infinity', '-Infinity');

create or replace view ttrail_internal.retos_annual as
with months as (
  select season, athlete_id, display_name, sex, month,
         max(case category_rank when 1 then 5 when 2 then 3 when 3 then 1 else 0 end) as podium
  from ttrail_internal.retos_monthly
  group by season, athlete_id, display_name, sex, month
), islands as (
  select *, month - row_number() over (partition by season, athlete_id order by month) as island
  from months
), runs as (
  select season, athlete_id, display_name, sex,
         count(*) as run, sum(podium) as podium
  from islands
  group by season, athlete_id, display_name, sex, island
), totals as (
  select season, athlete_id, display_name, sex,
         sum(run)::int as participations, max(run)::int as best_streak,
         sum(podium)::int as podium_points, (sum(run / 3) * 2)::int as streak_points
  from runs
  group by season, athlete_id, display_name, sex
), scores as (
  select *, participations * 5 as participation_points,
         case when participations=12 then 20 else 0 end as annual_bonus
  from totals
), final as (
  select *, participation_points + podium_points + streak_points + annual_bonus as points from scores
)
select *, rank() over (partition by season, sex order by points desc) as category_rank
from final;

create or replace function public.ttrail_retos_monthly(p_challenge uuid, p_offset integer default 0)
returns table(athlete_id uuid, display_name text, sex text, mark numeric, category_rank bigint)
language sql stable security definer set search_path = ''
as $$
  select r.athlete_id, r.display_name::text, r.sex::text, r.mark::numeric, r.category_rank
  from ttrail_internal.retos_monthly r
  where r.challenge_id = p_challenge
    and exists (select 1 from public.ttrail_athletes a where a.id = auth.uid())
  order by r.sex, r.category_rank, r.athlete_id
  limit 250 offset greatest(p_offset, 0)
$$;

create or replace function public.ttrail_retos_annual(p_season integer, p_offset integer default 0)
returns table(athlete_id uuid, display_name text, sex text,
  participations integer, best_streak integer, podium_points integer, streak_points integer,
  points integer, participation_points integer, annual_bonus integer, category_rank bigint)
language sql stable security definer set search_path = ''
as $$
  select r.athlete_id, r.display_name::text, r.sex::text,
         r.participations, r.best_streak, r.podium_points, r.streak_points,
         r.points, r.participation_points, r.annual_bonus, r.category_rank
  from ttrail_internal.retos_annual r
  where r.season = p_season
    and exists (select 1 from public.ttrail_athletes a where a.id = auth.uid())
  order by r.sex, r.category_rank, r.athlete_id
  limit 250 offset greatest(p_offset, 0)
$$;

revoke all on function public.ttrail_retos_monthly(uuid, integer),
  public.ttrail_retos_annual(integer, integer) from public, anon;
grant execute on function public.ttrail_retos_monthly(uuid, integer),
  public.ttrail_retos_annual(integer, integer) to authenticated;


-- Only the definer RPC can write approved marks. Pending legacy reviews keep their guard.
drop function if exists public.ttrail_admin_import_marks(jsonb);
revoke insert, update, delete on public.ttrail_challenges from public, anon, authenticated;
revoke insert, delete on public.ttrail_challenge_entries from public, anon, authenticated;
drop policy if exists ttrail_pending_only on public.ttrail_challenge_entries;
create policy ttrail_pending_only on public.ttrail_challenge_entries as restrictive
 for update to authenticated,anon using (status='pending' and public.ttrail_is_admin()) with check (public.ttrail_is_admin());

drop trigger if exists ttrail_validate_challenge_review on public.ttrail_challenge_entries;
create trigger ttrail_validate_challenge_review before update on public.ttrail_challenge_entries
for each row when (old.status is distinct from 'approved' or new.mark is not distinct from old.mark)
execute function ttrail_internal.validate_review();

create table if not exists ttrail_internal.mark_history(
 batch uuid not null, actor uuid not null, recorded_at timestamptz not null default now(),
 source text not null, athlete_id uuid not null, challenge_id uuid not null,
 previous_mark numeric, new_mark numeric not null,
 primary key(batch,athlete_id,challenge_id)
);
revoke all on ttrail_internal.mark_history from public,anon,authenticated;

create or replace function public.ttrail_admin_import_marks(
 p_rows jsonb, p_source text, p_confirm boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r record;
 previous numeric;
 review text;
 result jsonb := '[]';
 batch_id uuid := gen_random_uuid();
begin
 if auth.uid() is null or public.ttrail_is_admin() is not true then raise exception 'Acceso no autorizado'; end if;
 if p_source is null or p_source not in ('manual','csv','excel','ia')
    or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500
 then raise exception 'Origen o lote inválido'; end if;
 if exists(select from jsonb_to_recordset(p_rows) x(athlete_id uuid,challenge_id uuid)
           group by athlete_id,challenge_id having count(*)>1)
 then raise exception 'Duplicados en el lote'; end if;
 if p_confirm then lock table public.ttrail_challenge_entries in share row exclusive mode; end if;
 for r in select x.*,c.metric,a.sex from jsonb_to_recordset(p_rows)
   x(athlete_id uuid,challenge_id uuid,mark numeric,expected numeric)
   left join public.ttrail_athletes a on a.id=x.athlete_id
   left join public.ttrail_challenges c on c.id=x.challenge_id and c.season=2027
     and c.month between 1 and 12 and c.published_at<=now()
 loop
  if r.sex is null or r.sex not in ('H','M') or r.metric is null
    or r.mark is null or not (r.mark>0 and r.mark<=100000000)
    or r.mark<>round(r.mark,3) or (r.metric='Participantes' and r.mark<>trunc(r.mark))
  then raise exception 'Atleta, reto publicado o marca inválidos'; end if;
  select mark,status into previous,review from public.ttrail_challenge_entries
    where athlete_id=r.athlete_id and challenge_id=r.challenge_id and status in ('pending','approved');
  if review='pending' then raise exception 'Resuelve primero la marca pendiente'; end if;
  if previous=r.mark then raise exception 'Marca duplicada'; end if;
  result:=result||jsonb_build_array(jsonb_build_object('athlete_id',r.athlete_id,
    'challenge_id',r.challenge_id,'mark',r.mark,'expected',previous));
  if p_confirm then
   if previous is distinct from r.expected then raise exception 'Marca modificada. Repite la previsualización'; end if;
   if previous is null then
    insert into public.ttrail_challenge_entries(athlete_id,challenge_id,mark,status,reviewed_by,reviewed_at)
    values(r.athlete_id,r.challenge_id,r.mark,'approved',auth.uid(),now());
   else
    update public.ttrail_challenge_entries set mark=r.mark,reviewed_by=auth.uid(),reviewed_at=now()
    where athlete_id=r.athlete_id and challenge_id=r.challenge_id and status='approved';
   end if;
   insert into ttrail_internal.mark_history(batch,actor,source,athlete_id,challenge_id,previous_mark,new_mark)
   values(batch_id,auth.uid(),p_source,r.athlete_id,r.challenge_id,previous,r.mark);
  end if;
 end loop;
 return result;
end $$;
revoke all on function public.ttrail_admin_import_marks(jsonb,text,boolean) from public,anon;
grant execute on function public.ttrail_admin_import_marks(jsonb,text,boolean) to authenticated;
commit;
