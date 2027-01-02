-- ClearTube Account Cloud Sync Schema (Free Supabase Project)
-- Paste this entire file into: Supabase Dashboard -> SQL Editor -> New Query -> Run

create table if not exists public.cleartube_sync (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Enable strict Row Level Security so every user can ONLY read/write their OWN data!
alter table public.cleartube_sync enable row level security;

drop policy if exists "Users read own sync data" on public.cleartube_sync;
create policy "Users read own sync data"
  on public.cleartube_sync for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own sync data" on public.cleartube_sync;
create policy "Users insert own sync data"
  on public.cleartube_sync for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own sync data" on public.cleartube_sync;
create policy "Users update own sync data"
  on public.cleartube_sync for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own sync data" on public.cleartube_sync;
create policy "Users delete own sync data"
  on public.cleartube_sync for delete
  using (auth.uid() = user_id);
