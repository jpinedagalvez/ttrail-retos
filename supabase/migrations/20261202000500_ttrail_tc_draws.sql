begin;

create table ttrail_internal.tc_draws (
  id bigint generated always as identity primary key,
  season integer not null,
  month integer not null check (month between 0 and 12),
  points numeric not null,
  candidates uuid[] not null check (cardinality(candidates) >= 2),
  drawn_order uuid[] not null,
  conducted_by uuid not null,
  conducted_at timestamptz not null default now(),
  unique (season, month, points, candidates)
);

-- Month 0 represents the annual standings. Monthly draws use unfiltered scores.
create or replace view ttrail_internal.tc_draw_groups as
with points_by_period as (
  select season, 0 as month, athlete_id, points::numeric as points
  from public.ttrail_tc_annual
  union all
  select season, month, athlete_id, sum(points)::numeric
  from public.ttrail_tc_scores
  group by season, month, athlete_id
)
select season, month, points, array_agg(athlete_id order by athlete_id) as candidates
from points_by_period
group by season, month, points
having count(*) > 1;

create or replace function public.ttrail_tc_conduct_draw(p_season integer, p_month integer, p_points numeric)
returns uuid[] language plpgsql volatile security definer set search_path = ''
as $$
declare
  eligible uuid[];
  result uuid[];
begin
  if auth.uid() is null or public.ttrail_is_admin() is not true then
    raise exception 'Solo administración puede realizar sorteos';
  end if;
  if p_month not between 0 and 12 or p_month is null or p_season not between 2000 and 9998 or p_season is null then
    raise exception 'Periodo inválido';
  end if;
  -- Allow the last activity week to close before resolving an official tie.
  if now() < ttrail_internal.tc_registration_deadline(
    (make_date(p_season, case when p_month = 0 then 12 else p_month end, 1)
      + interval '1 month')::date - 1
  ) then raise exception 'El periodo de registro aún está abierto'; end if;

  select g.candidates into eligible from ttrail_internal.tc_draw_groups g
  where g.season = p_season and g.month = p_month and g.points = p_points;
  if eligible is null then raise exception 'No existe este empate en la clasificación oficial'; end if;
  select array_agg(candidate order by random()) into result from unnest(eligible) as candidate;

  insert into ttrail_internal.tc_draws(season,month,points,candidates,drawn_order,conducted_by)
  values(p_season,p_month,p_points,eligible,result,auth.uid())
  on conflict (season,month,points,candidates) do nothing;
  select d.drawn_order into result from ttrail_internal.tc_draws d
  where d.season=p_season and d.month=p_month and d.points=p_points and d.candidates=eligible;
  return result;
end $$;

create or replace function public.ttrail_tc_draw_audit(p_season integer, p_month integer)
returns table(points numeric, drawn_order uuid[], conducted_at timestamptz, current_result boolean)
language sql stable security definer set search_path = ''
as $$
  select d.points, d.drawn_order, d.conducted_at,
         exists (select 1 from ttrail_internal.tc_draw_groups g
                 where g.season=d.season and g.month=d.month
                   and g.points=d.points and g.candidates=d.candidates)
  from ttrail_internal.tc_draws d
  where d.season=p_season and d.month=p_month
    and exists (select 1 from public.ttrail_athletes a where a.id=auth.uid()
                and (a.tcenter_enabled or a.role in ('admin','coach')))
  order by d.conducted_at desc, d.id desc
$$;

revoke all on function public.ttrail_tc_conduct_draw(integer,integer,numeric),
  public.ttrail_tc_draw_audit(integer,integer) from public, anon;
grant execute on function public.ttrail_tc_conduct_draw(integer,integer,numeric),
  public.ttrail_tc_draw_audit(integer,integer) to authenticated;

commit;
