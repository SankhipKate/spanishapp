-- Apply once before deploying 0.36.20. A name collision aborts the transaction.
begin;
create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sheet_url text not null check (sheet_url ~ '^https://docs[.]google[.]com/spreadsheets/d/[a-zA-Z0-9_-]+([/?#]|$)'),
  sheet_range text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
revoke all on public.user_settings from public, anon, authenticated;
grant select, insert, update on public.user_settings to authenticated;
create policy settings_read on public.user_settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy settings_create on public.user_settings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy settings_change on public.user_settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
notify pgrst, 'reload schema';
commit;
