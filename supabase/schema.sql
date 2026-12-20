-- TariganView Supabase Schema (Personal Cross-Device Sync)
-- Jalankan SQL ini sekali di Supabase Dashboard -> SQL Editor.

create table if not exists public.tarigan_terminal_state (
  profile_id text primary key default 'default',
  theme text not null default 'dark',
  layout text not null default '1x1',
  panes jsonb not null default '[]'::jsonb,
  watchlist jsonb not null default '[]'::jsonb,
  indicator_params jsonb not null default '{}'::jsonb,
  buddy_messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tarigan_drawings (
  id text not null,
  profile_id text not null default 'default',
  symbol text not null,
  name text not null,
  points jsonb not null default '[]'::jsonb,
  styles jsonb,
  updated_at timestamptz not null default now(),
  primary key (profile_id, id)
);

create index if not exists idx_tarigan_drawings_profile_symbol
  on public.tarigan_drawings (profile_id, symbol);

-- Untuk penggunaan pribadi cepat (tanpa login user terpisah),
-- aktifkan RLS dengan policy terbuka berbasis profile_id pribadi
-- atau batasi via anon key + profile_id unik di .env.local (NEXT_PUBLIC_TARIGAN_PROFILE_ID).
alter table public.tarigan_terminal_state enable row level security;
alter table public.tarigan_drawings enable row level security;

drop policy if exists "tarigan_state_all" on public.tarigan_terminal_state;
create policy "tarigan_state_all"
  on public.tarigan_terminal_state
  for all
  using (true)
  with check (true);

drop policy if exists "tarigan_drawings_all" on public.tarigan_drawings;
create policy "tarigan_drawings_all"
  on public.tarigan_drawings
  for all
  using (true)
  with check (true);

-- Optional columns for Stockbit-inspired Price Alerts & Trade Plans sync
alter table public.tarigan_terminal_state
  add column if not exists price_alerts jsonb not null default '[]'::jsonb;
alter table public.tarigan_terminal_state
  add column if not exists trade_plans jsonb not null default '[]'::jsonb;
