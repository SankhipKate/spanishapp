-- Apply once in Supabase SQL Editor before enabling the frequency mode.
-- Existing user_settings / progress tables remain unchanged.
begin;
create table if not exists public.frequency_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null check (revision > 0),
  document jsonb not null check (
    jsonb_typeof(document) = 'object'
    and document ?& array['schema','source','cards','excluded']
    and document->>'schema' = '1'
    and document->>'source' in ('sheet','frequency')
    and jsonb_typeof(document->'cards') = 'array'
    and jsonb_typeof(document->'excluded') = 'array'
  )
);
alter table public.frequency_profiles enable row level security;
revoke all on public.frequency_profiles from public, anon, authenticated;
grant select, insert, update on public.frequency_profiles to authenticated;
drop policy if exists frequency_read on public.frequency_profiles;
drop policy if exists frequency_create on public.frequency_profiles;
drop policy if exists frequency_change on public.frequency_profiles;
create policy frequency_read on public.frequency_profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy frequency_create on public.frequency_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy frequency_change on public.frequency_profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
notify pgrst, 'reload schema';
commit;
