begin;

update storage.buckets
set public = false, file_size_limit = 10485760
where id = 'ttrail-evidence';

create or replace function ttrail_internal.validate_evidence_reference()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  object_name text;
begin
  if tg_op = 'UPDATE' then
    if new.evidence_url is not distinct from old.evidence_url and new.athlete_id = old.athlete_id then
      return new;
    end if;
  end if;
  if new.evidence_url is null or new.evidence_url !~ '^private:' then return new; end if;

  object_name := substr(new.evidence_url, 9);
  if split_part(object_name, '/', 1) <> new.athlete_id::text
     or object_name !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|jpeg|png|webp|gpx|fit|tcx)$'
     or not exists (
       select 1 from storage.objects o where o.bucket_id = 'ttrail-evidence' and o.name = object_name
     ) then
    raise exception 'La evidencia privada no pertenece al atleta o no existe';
  end if;
  return new;
end $$;

create trigger ttrail_challenge_evidence_reference
before insert or update of evidence_url, athlete_id on public.ttrail_challenge_entries
for each row execute function ttrail_internal.validate_evidence_reference();

create trigger ttrail_tc_evidence_reference
before insert or update of evidence_url, athlete_id on public.ttrail_tc_entries
for each row execute function ttrail_internal.validate_evidence_reference();

-- Inventory only. Storage deletion also removes the backing object and must use its API.
create or replace function public.ttrail_evidence_orphans()
returns table(object_name text, uploaded_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.name, o.created_at from storage.objects o
  where auth.uid() is not null and public.ttrail_is_admin() is true
    and o.bucket_id = 'ttrail-evidence'
    and o.created_at < now() - interval '24 hours'
    and not exists (
      select 1 from public.ttrail_challenge_entries e where e.evidence_url = 'private:' || o.name
    )
    and not exists (
      select 1 from public.ttrail_tc_entries e where e.evidence_url = 'private:' || o.name
    )
  order by o.created_at, o.name
  limit 250
$$;
revoke all on function public.ttrail_evidence_orphans() from public, anon;
grant execute on function public.ttrail_evidence_orphans() to authenticated;

commit;
