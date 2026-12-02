begin;

-- Keep the source rows private. The public RPCs expose only published, approved results.
create schema if not exists ttrail_internal;
revoke all on schema ttrail_internal from public, anon, authenticated;

create table ttrail_internal.retos_season_categories (
  season integer not null,
  athlete_id uuid not null,
  sex text not null check (sex in ('H', 'M')),
  season_size text not null check (season_size in ('XS', 'S', 'M')),
  primary key (season, athlete_id)
);

-- Existing participants begin with their recorded category at migration time.
insert into ttrail_internal.retos_season_categories(season, athlete_id, sex, season_size)
select distinct c.season, a.id, a.sex::text, a.season_size::text
from public.ttrail_challenge_entries e
join public.ttrail_challenges c on c.id = e.challenge_id
join public.ttrail_athletes a on a.id = e.athlete_id
where a.sex in ('H', 'M') and a.season_size in ('XS', 'S', 'M');

create or replace function ttrail_internal.assign_retos_category()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into ttrail_internal.retos_season_categories(season, athlete_id, sex, season_size)
  select c.season, a.id, a.sex::text, a.season_size::text
  from public.ttrail_challenges c cross join public.ttrail_athletes a
  where c.id = new.challenge_id and a.id = new.athlete_id
    and a.sex in ('H', 'M') and a.season_size in ('XS', 'S', 'M')
  on conflict (season, athlete_id) do nothing;
  if not exists (
    select 1 from ttrail_internal.retos_season_categories s
    join public.ttrail_challenges c on c.season = s.season
    where c.id = new.challenge_id and s.athlete_id = new.athlete_id
  ) then raise exception 'Se requiere una categoría de temporada para registrar la marca'; end if;
  return new;
end $$;

create trigger ttrail_assign_retos_category before insert on public.ttrail_challenge_entries
for each row execute function ttrail_internal.assign_retos_category();

create or replace view ttrail_internal.retos_monthly as
select c.id as challenge_id, c.season, c.month, a.id as athlete_id,
       a.display_name, s.sex, s.season_size, e.mark,
       rank() over (
         partition by c.id, s.sex, s.season_size
         order by case when c.metric ~* 'vam|desnivel|distancia' then -e.mark else e.mark end
       ) as category_rank
from public.ttrail_challenge_entries e
join public.ttrail_challenges c on c.id = e.challenge_id
join public.ttrail_athletes a on a.id = e.athlete_id
join ttrail_internal.retos_season_categories s on s.season = c.season and s.athlete_id = a.id
where e.status = 'approved' and c.published_at <= now()
  and e.mark > 0 and e.mark::text not in ('NaN', 'Infinity', '-Infinity');

create or replace view ttrail_internal.retos_annual as
with months as (
  select season, athlete_id, display_name, sex, season_size, month,
         max(case category_rank when 1 then 5 when 2 then 3 when 3 then 1 else 0 end) as podium
  from ttrail_internal.retos_monthly
  group by season, athlete_id, display_name, sex, season_size, month
), islands as (
  select *, month - row_number() over (partition by season, athlete_id order by month) as island
  from months
), runs as (
  select season, athlete_id, display_name, sex, season_size,
         count(*) as run, sum(podium) as podium
  from islands
  group by season, athlete_id, display_name, sex, season_size, island
), totals as (
  select season, athlete_id, display_name, sex, season_size,
         sum(run)::int as participations, max(run)::int as best_streak,
         sum(podium)::int as podium_points, (sum(run / 3) * 2)::int as streak_points
  from runs
  group by season, athlete_id, display_name, sex, season_size
), scores as (
  select *, participations * 5 + podium_points + streak_points as points,
         case when participations >= 12 then 'Oro'
              when participations >= 9 then 'Plata'
              when participations >= 6 then 'Bronce' end as recognition
  from totals
)
select *, rank() over (partition by season, sex, season_size order by points desc) as category_rank
from scores;

create or replace function public.ttrail_retos_monthly(p_challenge uuid, p_offset integer default 0)
returns table(athlete_id uuid, display_name text, sex text, season_size text, mark numeric, category_rank bigint)
language sql stable security definer set search_path = ''
as $$
  select r.athlete_id, r.display_name::text, r.sex::text, r.season_size::text, r.mark::numeric, r.category_rank
  from ttrail_internal.retos_monthly r
  where r.challenge_id = p_challenge
    and exists (select 1 from public.ttrail_athletes a where a.id = auth.uid())
  order by r.sex, r.season_size, r.category_rank, r.athlete_id
  limit 250 offset greatest(p_offset, 0)
$$;

create or replace function public.ttrail_retos_annual(p_season integer, p_offset integer default 0)
returns table(athlete_id uuid, display_name text, sex text, season_size text,
  participations integer, best_streak integer, podium_points integer, streak_points integer,
  points integer, recognition text, category_rank bigint)
language sql stable security definer set search_path = ''
as $$
  select r.athlete_id, r.display_name::text, r.sex::text, r.season_size::text,
         r.participations, r.best_streak, r.podium_points, r.streak_points,
         r.points, r.recognition, r.category_rank
  from ttrail_internal.retos_annual r
  where r.season = p_season
    and exists (select 1 from public.ttrail_athletes a where a.id = auth.uid())
  order by r.sex, r.season_size, r.category_rank, r.athlete_id
  limit 250 offset greatest(p_offset, 0)
$$;

revoke all on function public.ttrail_retos_monthly(uuid, integer),
  public.ttrail_retos_annual(integer, integer) from public, anon;
grant execute on function public.ttrail_retos_monthly(uuid, integer),
  public.ttrail_retos_annual(integer, integer) to authenticated;

commit;
