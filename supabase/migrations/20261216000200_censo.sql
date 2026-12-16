create table ttrail_internal.census (
 email text primary key, added_by uuid not null, added_at timestamptz not null default now()
);
create table ttrail_internal.enrolments (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null, display_name text not null, sex text not null check(sex in ('H','M')),
 requested_at timestamptz not null default now(), decision text not null default 'pending',
 decided_by uuid, decided_at timestamptz
);
revoke all on ttrail_internal.census,ttrail_internal.enrolments from public,anon,authenticated;
alter table ttrail_internal.census enable row level security;
alter table ttrail_internal.enrolments enable row level security;

create function public.ttrail_has_profile() returns boolean language sql stable security definer set search_path=''
as $$ select exists(select from public.ttrail_athletes where id=auth.uid()) $$;
revoke all on function public.ttrail_has_profile() from public,anon;
grant execute on function public.ttrail_has_profile() to authenticated;
create policy registered_read on public.ttrail_athletes as restrictive for select to authenticated using ((select public.ttrail_has_profile()));
create policy registered_read on public.ttrail_challenges as restrictive for select to authenticated using ((select public.ttrail_has_profile()));
create policy registered_read on public.ttrail_challenge_entries as restrictive for select to authenticated using ((select public.ttrail_has_profile()));
create policy registered_read on public.ttrail_events as restrictive for select to authenticated using ((select public.ttrail_has_profile()));

create function public.ttrail_admin_census(p_emails text[],p_confirm boolean default false)
returns table(email text,state text) language plpgsql security definer set search_path='' as $$
declare address text;
begin
 if auth.uid() is null or public.ttrail_is_admin() is not true then raise exception 'Acceso denegado'; end if;
 if coalesce(cardinality(p_emails),0) not between 1 and 1000 or
  exists(select from unnest(p_emails) e group by lower(trim(e)) having count(*)>1)
 then raise exception 'Lote vacío, duplicado o demasiado grande'; end if;
 for address in select lower(trim(e)) from unnest(p_emails) e order by 1 loop
  if address is null or length(address)>254 or address !~ '^[^[:space:]@,;]+@[^[:space:]@,;]+[.][^[:space:]@,;]+$'
  then raise exception 'Correo inválido'; end if;
  email:=address;
  if exists(select from auth.users u join public.ttrail_athletes a on a.id=u.id where lower(u.email)=address) then state:='member';
  elsif p_confirm then
   insert into ttrail_internal.census values(address,auth.uid(),now()) on conflict do nothing;
   state:=case when found then 'added' else 'listed' end;
  elsif exists(select from ttrail_internal.census c where c.email=address) then state:='listed';
  else state:='new'; end if;
  return next;
 end loop;
end $$;

create function public.ttrail_enrol(p_name text default null,p_sex text default null)
returns text language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); address text; prior text;
begin
 select lower(trim(email)) into address from auth.users where id=who and email_confirmed_at is not null
  and deleted_at is null and (banned_until is null or banned_until<=now()) for update;
 if coalesce(address,'')='' then raise exception 'Verifica primero tu correo'; end if;
 if public.ttrail_has_profile() then return 'active'; end if;
 select decision into prior from ttrail_internal.enrolments where id=who and email=address for update;
 if p_name is null and p_sex is null then return case when prior in ('pending','rejected') then prior else 'form' end; end if;
 if coalesce(length(trim(p_name)),0) not between 2 and 120 or coalesce(p_sex,'') not in ('H','M')
 then raise exception 'Nombre o sexo inválido'; end if;
 if prior='rejected' then return prior; end if;
 delete from ttrail_internal.census where email=address;
 if found then
  insert into public.ttrail_athletes(id,display_name,sex,tcenter_enabled,role)
  values(who,trim(p_name),p_sex,false,'athlete') on conflict(id) do nothing;
  delete from ttrail_internal.enrolments where id=who;
  return 'active';
 end if;
 insert into ttrail_internal.enrolments(id,email,display_name,sex) values(who,address,trim(p_name),p_sex)
 on conflict(id) do update set email=excluded.email,display_name=excluded.display_name,sex=excluded.sex,
 requested_at=now(),decision='pending',decided_by=null,decided_at=null;
 return 'pending';
end $$;

create function public.ttrail_admin_requests() returns table(id uuid,email text,display_name text,sex text,requested_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.ttrail_is_admin() is not true then raise exception 'Acceso denegado'; end if;
 return query select e.id,e.email,e.display_name,e.sex,e.requested_at from ttrail_internal.enrolments e
 join auth.users u on u.id=e.id and lower(u.email)=e.email and u.email_confirmed_at is not null and u.deleted_at is null
 where e.decision='pending' and not exists(select from public.ttrail_athletes a where a.id=e.id)
 order by e.requested_at,e.id limit 100;
end $$;
create function public.ttrail_admin_decide(p_id uuid,p_approve boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare r ttrail_internal.enrolments; address text;
begin
 if auth.uid() is null or public.ttrail_is_admin() is not true or p_approve is null then raise exception 'Acceso denegado'; end if;
 select lower(email) into address from auth.users where id=p_id and email_confirmed_at is not null and deleted_at is null for update;
 select * into r from ttrail_internal.enrolments where id=p_id and email=address and decision='pending' for update;
 if not found or exists(select from public.ttrail_athletes where id=p_id) then raise exception 'Solicitud ya resuelta o modificada'; end if;
 if p_approve then
  insert into public.ttrail_athletes(id,display_name,sex,tcenter_enabled,role) values(r.id,r.display_name,r.sex,false,'athlete');
 end if;
 delete from ttrail_internal.census where email=r.email;
 update ttrail_internal.enrolments set decision=case when p_approve then 'active' else 'rejected' end,
 decided_by=auth.uid(),decided_at=now() where id=p_id;
 return true;
end $$;
revoke all on function public.ttrail_admin_census(text[],boolean),public.ttrail_enrol(text,text),public.ttrail_admin_requests(),public.ttrail_admin_decide(uuid,boolean) from public,anon;
grant execute on function public.ttrail_admin_census(text[],boolean),public.ttrail_enrol(text,text),public.ttrail_admin_requests(),public.ttrail_admin_decide(uuid,boolean) to authenticated;
