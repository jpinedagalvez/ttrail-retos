-- El registro interno sigue siendo privado. La fila 101 indica si hay otra página.
create or replace function public.ttrail_admin_mark_history(p_offset integer default 0)
returns table(recorded_at timestamptz, actor_name text, source text, athlete_name text,
 challenge_id uuid, challenge_title text, previous_mark numeric, new_mark numeric, batch uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
 if auth.uid() is null or public.ttrail_is_admin() is not true then
  raise exception 'Acceso no autorizado' using errcode='42501';
 end if;
 if p_offset is null or p_offset<0 then raise exception 'Página inválida'; end if;
 return query
 select h.recorded_at,coalesce(u.display_name,h.actor::text),h.source,
        coalesce(a.display_name,h.athlete_id::text),h.challenge_id,
        coalesce(c.title,h.challenge_id::text),h.previous_mark,h.new_mark,h.batch
 from ttrail_internal.mark_history h
 left join public.ttrail_athletes u on u.id=h.actor
 left join public.ttrail_athletes a on a.id=h.athlete_id
 left join public.ttrail_challenges c on c.id=h.challenge_id
 order by h.recorded_at desc,h.batch,h.athlete_id,h.challenge_id
 limit 101 offset p_offset;
end $$;
revoke all on function public.ttrail_admin_mark_history(integer) from public,anon;
grant execute on function public.ttrail_admin_mark_history(integer) to authenticated;

-- Vincular por correo nunca debe sobrescribir un perfil ya registrado.
create or replace function public.ttrail_admin_save_athlete(
 p_id uuid,p_email text,p_name text,p_sex text,p_tcenter boolean,p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target uuid:=p_id;
begin
 if auth.uid() is null or public.ttrail_is_admin() is not true then
  raise exception 'Acceso no autorizado' using errcode='42501';
 end if;
 if coalesce(length(trim(p_name)),0) not between 2 and 120
    or coalesce(p_sex,'') not in ('H','M') or p_tcenter is null
    or coalesce(p_role,'') not in ('athlete','coach','admin') then
  raise exception 'Datos de atleta no válidos';
 end if;
 if target is null then
  select id into target from auth.users where lower(email)=lower(trim(p_email)) and deleted_at is null;
  if target is null then raise exception 'Cuenta no encontrada. Usa Nuevo atleta para crearla.'; end if;
  insert into public.ttrail_athletes(id,display_name,sex,tcenter_enabled,role)
  values(target,trim(p_name),p_sex,p_tcenter,p_role) on conflict(id) do nothing;
  if not found then raise exception 'Perfil ya registrado. Selecciónalo para editarlo.'; end if;
 else
  if target=auth.uid() and p_role<>'admin' then raise exception 'No puedes retirar tu propio rol de administrador'; end if;
  update public.ttrail_athletes set display_name=trim(p_name),sex=p_sex,
   tcenter_enabled=p_tcenter,role=p_role where id=target;
  if not found then raise exception 'Atleta no encontrado'; end if;
 end if;
 return target;
end $$;
revoke all on function public.ttrail_admin_save_athlete(uuid,text,text,text,boolean,text) from public,anon;
grant execute on function public.ttrail_admin_save_athlete(uuid,text,text,text,boolean,text) to authenticated;
