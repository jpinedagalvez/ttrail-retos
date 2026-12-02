begin;

create or replace function ttrail_internal.tc_registration_deadline(activity_day date)
returns timestamptz language sql immutable strict set search_path = ''
as $$
  -- The deadline includes the full minute 23:59 on the Monday after the week.
  select (activity_day - (extract(isodow from activity_day)::int - 1) + 7)::timestamp
         at time zone 'Europe/Madrid'
$$;

create or replace function ttrail_internal.validate_tc_submission()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  day_of_week int := extract(isodow from new.activity_date);
begin
  if actor is null then
    raise exception 'Se requiere una sesión para registrar una actividad';
  end if;
  select a.role into actor_role from public.ttrail_athletes a where a.id = actor;
  if actor_role is null or not exists (
    select 1 from public.ttrail_athletes a where a.id = new.athlete_id and a.tcenter_enabled
  ) then
    raise exception 'Se requiere inscripción activa en T-Center';
  end if;
  if actor <> new.athlete_id
     and (actor_role not in ('coach','admin') or new.kind not in ('TTR','TR')) then
    raise exception 'Solo se permite registrar una asistencia a clase para otro atleta';
  end if;
  if new.submitted_by is not null and new.submitted_by <> actor then
    raise exception 'El autor de la actividad no coincide con la sesión';
  end if;
  new.submitted_by := actor;
  if new.status is distinct from 'pending' or new.reviewed_at is not null or new.reviewed_by is not null then
    raise exception 'La actividad debe comenzar pendiente de validación';
  end if;
  if new.activity_date is null or new.activity_date > (now() at time zone 'Europe/Madrid')::date
     or now() >= ttrail_internal.tc_registration_deadline(new.activity_date) then
    raise exception 'Fecha de actividad fuera del plazo de registro';
  end if;

  case new.kind
    when 'TTR' then
      if day_of_week not in (1,3) then raise exception 'T-TRAIL se celebra lunes y miércoles'; end if;
    when 'TR' then
      if day_of_week not in (2,4) then raise exception 'T-Run se celebra martes y jueves'; end if;
    when 'TRK' then
      if (new.distance_km is not null and (new.distance_km < 0 or new.distance_km::text in ('NaN','Infinity','-Infinity')))
         or (new.elevation_m is not null and (new.elevation_m < 0 or new.elevation_m::text in ('NaN','Infinity','-Infinity')))
         or (coalesce(new.distance_km,0) < 10 and coalesce(new.elevation_m,0) < 500) then
        raise exception 'Un track requiere 10 km o 500 m positivos en una actividad';
      end if;
    when 'ST','AE','IBKT','OP' then
      if not exists (
        select 1 from public.ttrail_events e where e.id = new.event_id and e.official
          and e.kind = new.kind and e.event_date = new.activity_date
      ) then raise exception 'La actividad debe corresponder a un evento oficial'; end if;
    else raise exception 'Actividad desconocida';
  end case;
  if new.kind in ('TTR','TR','TRK') and new.event_id is not null then
    raise exception 'Las clases y los tracks semanales se registran sin evento';
  end if;
  return new;
end $$;

create trigger ttrail_validate_tc_submission before insert on public.ttrail_tc_entries
for each row execute function ttrail_internal.validate_tc_submission();

create unique index if not exists tc_one_track_week on public.ttrail_tc_entries
  (athlete_id, date_trunc('week',activity_date::timestamp))
  where kind = 'TRK' and status <> 'rejected';

commit;
