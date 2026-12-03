create or replace function public.ttrail_admin_import_marks(p_rows jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or not public.ttrail_is_admin() then raise exception 'Acceso no autorizado'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Formato inválido'; end if;
 n:=jsonb_array_length(p_rows);
 if n<1 or n>500 then raise exception 'Entre 1 y 500 marcas'; end if;
 if exists(select 1 from jsonb_to_recordset(p_rows) r(athlete_id uuid,challenge_id uuid,mark numeric)
 left join public.ttrail_athletes a on a.id=r.athlete_id
 left join public.ttrail_challenges c on c.id=r.challenge_id
 where a.id is null or c.id is null or c.season<>2027 or r.mark is null or r.mark<=0 or r.mark::text in ('NaN','Infinity','-Infinity'))
 then raise exception 'Atleta, reto o marca inválidos'; end if;
 if exists(select 1 from jsonb_to_recordset(p_rows) r(athlete_id uuid,challenge_id uuid,mark numeric)
 group by athlete_id,challenge_id having count(*)>1) then raise exception 'Duplicados en el archivo'; end if;
 lock table public.ttrail_challenge_entries in share row exclusive mode;
 if exists(select 1 from jsonb_to_recordset(p_rows) r(athlete_id uuid,challenge_id uuid,mark numeric)
 join public.ttrail_challenge_entries e on e.athlete_id=r.athlete_id and e.challenge_id=r.challenge_id
 where e.status in ('pending','approved')) then raise exception 'Ya existe una marca pendiente o aprobada'; end if;
 insert into public.ttrail_challenge_entries(athlete_id,challenge_id,mark,status)
 select athlete_id,challenge_id,mark,'pending' from jsonb_to_recordset(p_rows) r(athlete_id uuid,challenge_id uuid,mark numeric);
 return n;
end $$;
revoke all on function public.ttrail_admin_import_marks(jsonb) from public,anon;
grant execute on function public.ttrail_admin_import_marks(jsonb) to authenticated;