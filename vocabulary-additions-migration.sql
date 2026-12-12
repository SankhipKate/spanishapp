-- Record the first day each signed-in user discovers a new dictionary card.
-- Rows are unique per user and word so refreshing on a second device does not
-- count the same card again.
create table if not exists public.vocabulary_additions (
  user_id uuid not null references auth.users(id) on delete cascade,
  word_id text not null,
  added_on date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, word_id)
);

alter table public.vocabulary_additions enable row level security;
grant select, insert on public.vocabulary_additions to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'vocabulary_additions'
      and policyname = 'Users can read own vocabulary additions'
  ) then
    create policy "Users can read own vocabulary additions"
      on public.vocabulary_additions for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'vocabulary_additions'
      and policyname = 'Users can add own vocabulary additions'
  ) then
    create policy "Users can add own vocabulary additions"
      on public.vocabulary_additions for insert to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
end;
$$;
