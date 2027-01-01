-- Already applied to linked Supabase project on 2027-01-01.
-- Historical 2026 records are keyed by displayed participant name because
-- the live ttrail_athletes table is linked to auth.users and does not
-- contain the legacy WhatsApp participants.
create table if not exists public.ttrail_historical_results (
 id uuid primary key default gen_random_uuid(),
 season integer not null check (season=2026),
 month integer not null check (month between 1 and 12),
 challenge_title text not null,
 athlete_name text not null,
 sex text not null check (sex in ('H','M')),
 mark_seconds integer not null check(mark_seconds>0),
 verification_status text not null check (verification_status in ('official_chat','declared_pending_evidence','evidence_reviewed','admin_confirmed')),
 source_note text not null default '',
 created_at timestamptz not null default now(),
 unique(season,month,athlete_name)
);
alter table public.ttrail_historical_results enable row level security;
revoke all on public.ttrail_historical_results from anon, authenticated;
grant select on public.ttrail_historical_results to authenticated;
drop policy if exists "authenticated can read 2026 legacy results" on public.ttrail_historical_results;
create policy "authenticated can read 2026 legacy results" on public.ttrail_historical_results
 for select to authenticated using (true);
