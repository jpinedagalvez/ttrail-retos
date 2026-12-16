-- Perfil privado. El titular lo determina la sesión, nunca un parámetro del navegador.
create function public.ttrail_my_season_2027()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 who uuid := auth.uid();
 today date := (now() at time zone 'Europe/Madrid')::date;
 current_m integer := case when today < date '2027-01-01' then 0
  when today >= date '2028-01-01' then 13 else extract(month from today)::int end;
 result jsonb;
begin
 if who is null or not exists(select from public.ttrail_athletes where id=who) then
  raise exception 'Acceso denegado' using errcode='42501';
 end if;
 with annual as materialized (
  select * from ttrail_internal.retos_annual where season=2027
 ), mine as (
  select * from annual where athlete_id=who
 ), history as (
  select r.month,c.title,c.metric,r.mark,r.category_rank,
   r.month-row_number() over(order by r.month) as island
  from ttrail_internal.retos_monthly r join public.ttrail_challenges c on c.id=r.challenge_id
  where r.season=2027 and r.athlete_id=who and c.published_at<=now()
 ), runs as (
  select *,row_number() over(partition by island order by month) as streak,
   row_number() over(order by month) as completed
  from history
 ), earned as (
  select *,5 + case category_rank when 1 then 5 when 2 then 3 when 3 then 1 else 0 end
    + case when streak%3=0 then 2 else 0 end
    + case when completed=12 then 20 else 0 end as gained
  from runs
 ), timeline as (
  select month,title,metric,mark,category_rank,gained,sum(gained) over(order by month) as total
  from earned
 )
 select jsonb_build_object(
  'name',a.display_name,'sex',coalesce(m.sex,a.sex),'rank',m.category_rank,
  'points',coalesce(m.points,0),'best',coalesce(m.best_streak,0),
  'podiums',(select count(*) from history where category_rank<=3),
  'current_month',current_m,
  'streak',coalesce((select streak from runs where month>=current_m-1 order by month desc limit 1),0),
  'next_gap',(select min(p.points)-m.points from annual p where p.sex=m.sex and p.points>m.points),
  'podium_gap',(select greatest(0,min(p.points)-m.points) from annual p
    where p.sex=m.sex and p.category_rank<=3 having count(*)>0),
  'breakdown',jsonb_build_array(coalesce(m.participation_points,0),coalesce(m.podium_points,0),
   coalesce(m.streak_points,0),coalesce(m.annual_bonus,0)),
  'published',(select count(*) from public.ttrail_challenges where season=2027 and published_at<=now()),
  'history',coalesce((select jsonb_agg(to_jsonb(t) order by month) from timeline t),'[]'::jsonb)
 ) into result from public.ttrail_athletes a left join mine m on true where a.id=who;
 if coalesce((result->'history'->-1->>'total')::int,0)<>(result->>'points')::int then
  raise exception 'El desglose mensual no coincide con la clasificación anual';
 end if;
 return result;
end $$;
revoke all on function public.ttrail_my_season_2027() from public,anon;
grant execute on function public.ttrail_my_season_2027() to authenticated;
