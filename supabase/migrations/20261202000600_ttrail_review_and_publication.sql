begin;

create or replace function ttrail_internal.set_reto_publication()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.published_at := make_date(new.season,new.month,1)::timestamp at time zone 'Europe/Madrid';
  return new;
end $$;

create trigger ttrail_set_reto_publication
before insert or update of season, month, published_at on public.ttrail_challenges
for each row execute function ttrail_internal.set_reto_publication();

create or replace function ttrail_internal.validate_review()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if old.status is distinct from 'pending' or new.status not in ('approved','rejected')
     or new.status is null or actor is null or public.ttrail_is_admin() is not true then
    raise exception 'Solo administración puede resolver una solicitud pendiente';
  end if;
  if (to_jsonb(new) - array['status','reviewed_by','reviewed_at','updated_at'])
     is distinct from (to_jsonb(old) - array['status','reviewed_by','reviewed_at','updated_at']) then
    raise exception 'La validación no puede modificar los datos enviados';
  end if;
  new.reviewed_by := actor;
  new.reviewed_at := now();
  return new;
end $$;

create trigger ttrail_validate_challenge_review
before update on public.ttrail_challenge_entries
for each row execute function ttrail_internal.validate_review();

create trigger ttrail_validate_tc_review
before update on public.ttrail_tc_entries
for each row execute function ttrail_internal.validate_review();

commit;
