begin;

-- Restrictive policies are combined with existing grants and role policies.
-- They never grant access to rows the caller could not already read or submit.
alter table public.ttrail_challenges enable row level security;
create policy ttrail_challenges_publication_guard on public.ttrail_challenges
  as restrictive for select to anon, authenticated
  using (published_at <= now() or (
    (select auth.uid()) is not null and (select public.ttrail_is_admin())
  ));

alter table public.ttrail_challenge_entries enable row level security;
create policy ttrail_challenge_entries_publication_guard on public.ttrail_challenge_entries
  as restrictive for select to anon, authenticated
  using (exists (
    select 1 from public.ttrail_challenges c where c.id = challenge_id
  ));
create policy ttrail_challenge_submission_publication_guard on public.ttrail_challenge_entries
  as restrictive for insert to authenticated
  with check ((select public.ttrail_is_admin()) or (
    athlete_id = (select auth.uid()) and status = 'pending' and exists (
      select 1 from public.ttrail_challenges c where c.id = challenge_id and c.published_at <= now()
    )
  ));

-- Fail transactionally if legacy data contains duplicate active submissions.
-- A rejected submission remains auditable and the athlete can retry.
create unique index ttrail_one_active_challenge_mark
on public.ttrail_challenge_entries(athlete_id, challenge_id)
where status in ('pending', 'approved');

commit;
