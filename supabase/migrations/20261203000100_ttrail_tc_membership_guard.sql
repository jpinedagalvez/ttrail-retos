begin;

create policy ttrail_tc_membership_guard on public.ttrail_tc_entries
as restrictive for select to authenticated
using (exists (
  select 1 from public.ttrail_athletes a
  where a.id = (select auth.uid())
    and (a.tcenter_enabled or a.role in ('coach','admin'))
));

commit;
