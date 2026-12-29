-- Auction Arena: Complete PostgreSQL Schema for Supabase
-- Run this migration first, followed by 002_auction_rpcs.sql

create extension if not exists "pgcrypto";

-- 1. Users (maps to Supabase auth.users including anonymous sessions)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Manager',
  created_at timestamptz not null default now()
);

-- 2. Players catalog (Legends + IPL 2027 + future IPL seasons)
create table if not exists public.players (
  id text primary key,
  dataset_mode text not null check (dataset_mode in ('legends', 'ipl-2027')),
  full_name text not null,
  country text not null,
  is_indian boolean not null default false,
  era text,
  primary_role text not null check (primary_role in ('Batter', 'Wicketkeeper', 'All-Rounder', 'Fast Bowler', 'Spinner')),
  secondary_roles text[] not null default '{}',
  batting_style text,
  bowling_style text,
  age integer,
  base_price bigint not null check (base_price >= 0), -- integer rupees
  base_price_type text not null default 'estimated' check (base_price_type in ('official', 'estimated', 'custom')),
  official_auction_price bigint check (official_auction_price is null or official_auction_price >= 0),
  current_franchise text,
  acquisition_status text,
  stats_type text not null default 'estimated_rating',
  career_summary text,
  batting_rating integer not null check (batting_rating between 0 and 100),
  bowling_rating integer not null check (bowling_rating between 0 and 100),
  fielding_rating integer not null check (fielding_rating between 0 and 100),
  wicketkeeping_rating integer not null check (wicketkeeping_rating between 0 and 100),
  overall_rating integer not null check (overall_rating between 0 and 100),
  marquee boolean not null default false,
  data_source text,
  last_updated date not null default current_date
);
create index if not exists idx_players_mode_role on public.players(dataset_mode, primary_role);

create table if not exists public.player_stats (
  player_id text primary key references public.players(id) on delete cascade,
  career_stats jsonb not null default '{}'::jsonb,
  t20_stats jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.player_images (
  player_id text primary key references public.players(id) on delete cascade,
  image_url text,
  attribution text,
  licence text,
  updated_at timestamptz not null default now()
);

-- 3. Auction Rooms
create table if not exists public.auction_rooms (
  id uuid primary key default gen_random_uuid(),
  code char(6) unique not null,
  name text not null,
  host_user_id uuid references auth.users(id),
  status text not null default 'lobby' check (status in ('lobby', 'running', 'paused', 'completed')),
  rules_locked boolean not null default false,
  round integer not null default 1,
  current_lot_cursor integer not null default 0,
  state_version bigint not null default 1,
  commentary_text text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_rooms_code on public.auction_rooms(code);

-- 4. Room Auction Settings (1:1 per room, fully customizable JSONB rules)
create table if not exists public.auction_settings (
  room_id uuid primary key references public.auction_rooms(id) on delete cascade,
  preset_id text not null,
  preset_name text not null,
  mode text not null check (mode in ('legends', 'ipl-2027')),
  starting_purse bigint not null check (starting_purse > 0),
  min_squad_size integer not null check (min_squad_size >= 1),
  max_squad_size integer not null check (max_squad_size >= min_squad_size),
  target_squad_size integer not null,
  overseas_limit_enabled boolean not null default true,
  max_overseas_in_squad integer not null default 8,
  max_overseas_in_xi integer not null default 4,
  overseas_fee_cap_enabled boolean not null default false,
  overseas_fee_cap_amount bigint not null default 180000000,
  min_base_price bigint not null default 3000000,
  max_base_price bigint not null default 20000000,
  reserve_per_slot_enabled boolean not null default true,
  min_reserve_per_slot bigint not null default 3000000,
  max_spend_per_player bigint,
  countdown_seconds integer not null default 15,
  reset_seconds_on_bid integer not null default 15,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 5. Teams (always 10 franchises per room)
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  code text not null,
  name text not null,
  short_name text not null,
  city text not null,
  primary_color text not null,
  secondary_color text not null,
  accent_color text not null,
  starting_purse bigint not null check (starting_purse >= 0),
  remaining_purse bigint not null check (remaining_purse >= 0),
  spent_purse bigint not null default 0 check (spent_purse >= 0),
  is_bot boolean not null default true,
  ai_personality text not null default 'balanced' check (ai_personality in ('balanced', 'aggressive', 'economical', 'analytics')),
  unique (room_id, code)
);

-- 6. Bot Profiles
create table if not exists public.bot_profiles (
  team_id uuid primary key references public.teams(id) on delete cascade,
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  personality text not null default 'balanced',
  risk_tolerance numeric(4,2) not null default 0.50,
  created_at timestamptz not null default now()
);

-- 7. Room Participants & Team Members
create table if not exists public.room_participants (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  user_id uuid references auth.users(id),
  name text not null,
  role text not null check (role in ('host', 'manager', 'spectator')),
  team_id uuid references public.teams(id) on delete set null,
  ready boolean not null default false,
  connected boolean not null default true,
  last_seen_at timestamptz not null default now()
);
create index if not exists idx_participants_room on public.room_participants(room_id);

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  participant_id uuid not null references public.room_participants(id) on delete cascade,
  is_primary boolean not null default true,
  primary key (team_id, participant_id)
);

-- 8. Room Queue of Players
create table if not exists public.auction_players (
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  player_id text not null references public.players(id),
  queue_order integer not null,
  base_price bigint not null check (base_price >= 0),
  status text not null default 'queued' check (status in ('queued', 'active', 'sold', 'unsold', 'skipped')),
  round integer not null default 1,
  primary key (room_id, player_id)
);
create index if not exists idx_auction_players_queue on public.auction_players(room_id, queue_order);

-- 9. Active Lot State (1 active lot per room)
create table if not exists public.active_auctions (
  room_id uuid primary key references public.auction_rooms(id) on delete cascade,
  lot_index integer not null,
  player_id text not null references public.players(id),
  round integer not null default 1,
  phase text not null check (phase in ('idle', 'opening', 'bidding', 'sold', 'unsold')),
  base_price bigint not null check (base_price >= 0),
  current_bid bigint not null check (current_bid >= 0),
  leading_team_id uuid references public.teams(id),
  bid_version bigint not null default 0,
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  remaining_ms_on_pause integer,
  passed_team_ids uuid[] not null default '{}'
);

-- 10. Bids Ledger
create table if not exists public.bids (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  lot_index integer not null,
  player_id text not null references public.players(id),
  team_id uuid not null references public.teams(id),
  amount bigint not null check (amount >= 0),
  increment_amount bigint not null default 0,
  is_opening boolean not null default false,
  is_bot boolean not null default false,
  undone boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_bids_room_lot on public.bids(room_id, lot_index, created_at desc);

-- 11. Team Squads (STRICT UNIQUE CONSTRAINT prevents duplicate purchases of same player in a room!)
create table if not exists public.team_squads (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id text not null references public.players(id),
  purchase_price bigint not null check (purchase_price >= 0),
  welfare_surplus bigint not null default 0,
  acquired_at timestamptz not null default now(),
  unique (room_id, player_id)
);

-- 12. Auction Results
create table if not exists public.auction_results (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  lot_index integer not null,
  player_id text not null references public.players(id),
  status text not null check (status in ('sold', 'unsold')),
  winning_team_id uuid references public.teams(id),
  winning_price bigint,
  welfare_surplus bigint not null default 0,
  round integer not null default 1,
  bid_count integer not null default 0,
  finalized_at timestamptz not null default now(),
  unique (room_id, player_id)
);

-- 13. Audit Events Log
create table if not exists public.auction_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  event_type text not null,
  actor text not null,
  message text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_events_room_time on public.auction_events(room_id, created_at desc);

-- 14. Post-Auction Evaluations
create table if not exists public.team_evaluations (
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  rank integer not null,
  overall_score numeric(5,2) not null,
  evaluation jsonb not null,
  computed_at timestamptz not null default now(),
  primary key (room_id, team_id)
);

-- 15. Private Watchlists (only visible to that team's managers!)
create table if not exists public.watchlists (
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id text not null references public.players(id),
  created_at timestamptz not null default now(),
  primary key (room_id, team_id, player_id)
);

-- Row Level Security (RLS)
alter table public.players enable row level security;
alter table public.auction_rooms enable row level security;
alter table public.auction_settings enable row level security;
alter table public.teams enable row level security;
alter table public.room_participants enable row level security;
alter table public.active_auctions enable row level security;
alter table public.bids enable row level security;
alter table public.team_squads enable row level security;
alter table public.auction_results enable row level security;
alter table public.auction_events enable row level security;
alter table public.team_evaluations enable row level security;
alter table public.watchlists enable row level security;

-- Public read policies for non-secret catalog & room views
create policy "Players are readable by everyone" on public.players for select using (true);
create policy "Rooms readable by participants" on public.auction_rooms for select using (true);
create policy "Settings readable" on public.auction_settings for select using (true);
create policy "Teams readable" on public.teams for select using (true);
create policy "Active auctions readable" on public.active_auctions for select using (true);
create policy "Bids readable" on public.bids for select using (true);
create policy "Squads readable" on public.team_squads for select using (true);
create policy "Results readable" on public.auction_results for select using (true);
create policy "Events readable" on public.auction_events for select using (true);
create policy "Evaluations readable" on public.team_evaluations for select using (true);

-- Watchlists are STRICTLY private to the team's own managers
create policy "Watchlist private read" on public.watchlists
  for select using (
    exists (
      select 1 from public.room_participants rp
      where rp.room_id = watchlists.room_id
        and rp.team_id = watchlists.team_id
        and rp.user_id = auth.uid()
    )
  );
create policy "Watchlist private write" on public.watchlists
  for all using (
    exists (
      select 1 from public.room_participants rp
      where rp.room_id = watchlists.room_id
        and rp.team_id = watchlists.team_id
        and rp.user_id = auth.uid()
    )
  );

-- Enable Supabase Realtime publications for live multiplayer sync
alter publication supabase_realtime add table
  public.auction_rooms,
  public.auction_settings,
  public.teams,
  public.room_participants,
  public.active_auctions,
  public.bids,
  public.team_squads,
  public.auction_results,
  public.auction_events;
