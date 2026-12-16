-- Sólo agregados. El censo es una lista de autorizaciones consumibles.
create function public.ttrail_admin_dashboard_2027()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.ttrail_is_admin() is not true then
  raise exception 'Acceso denegado' using errcode='42501';
 end if;
 return (
  with calendar as (
   select m as month,c.id,c.published_at<=now() as live
   from generate_series(1,12) m left join public.ttrail_challenges c
    on c.month=m and c.season=2027
  ), results as (
   select c.month,e.athlete_id,e.status from calendar c
   join public.ttrail_challenge_entries e on e.challenge_id=c.id where c.live
  ), approved as (
   select distinct month,athlete_id from results where status='approved'
  ), first_month as (
   select athlete_id,min(month) as first from approved group by athlete_id
  ), monthly as (
   select c.month,
    case when c.id is null then 'missing' when c.live then 'live' else 'scheduled' end as state,
    (select count(*) from approved a where a.month=c.month) as participants,
    (select count(*) from first_month f where f.first=c.month) as newcomers,
    (select count(*) from results e where e.month=c.month and e.status='pending') as pending,
    (select count(*) from results e where e.month=c.month and e.status='rejected') as rejected,
    (select count(*) from ttrail_internal.mark_history h where h.challenge_id=c.id and c.live and h.previous_mark is not null) as corrections
   from calendar c
  )
  select jsonb_build_object(
   'as_of',now(),
   'profiles',(select count(*) from public.ttrail_athletes),
   'recent',(select count(*) from public.ttrail_athletes where created_at>=now()-interval '7 days'),
   'unused',(select count(*) from ttrail_internal.census c where not exists(
     select from auth.users u join public.ttrail_athletes a on a.id=u.id where lower(u.email)=c.email)),
   'requests',(select count(*) from ttrail_internal.enrolments e
     join auth.users u on u.id=e.id and lower(u.email)=e.email and u.email_confirmed_at is not null and u.deleted_at is null
     where e.decision='pending' and not exists(select from public.ttrail_athletes a where a.id=e.id)),
   'participants',(select count(*) from first_month),
   'approved',(select count(*) from approved),
   'months',(select jsonb_agg(to_jsonb(m) order by month) from monthly m)
  )
 );
end $$;
revoke all on function public.ttrail_admin_dashboard_2027() from public,anon;
grant execute on function public.ttrail_admin_dashboard_2027() to authenticated;
