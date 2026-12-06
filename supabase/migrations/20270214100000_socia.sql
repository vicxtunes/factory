-- Socia (owner, 2026-12-05): Aming's internal team app for running the social
-- media of organisations and people Aming onboards. These are NOT the
-- platform's `tenants` (those businesses manage their own socials through
-- packages/lib/social) — Socia clients are their own entity, each one Zernio
-- profile. The team signs in with their dashboard account (profiles); only a
-- boss or supervisor may use Socia. All access is server-side with the service
-- role via /api/socia (RLS is on but denies anon/authenticated), same posture
-- as social_posts. Contract: Socia repo docs/API_HANDOFF.md.

create table socia_clients (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 2 and 120),
  kind              text not null check (kind in ('organisation', 'person')),
  status            text not null default 'onboarding' check (status in ('onboarding', 'active', 'paused')),
  category          text not null default '' check (char_length(category) <= 60),
  contact_name      text not null default '' check (char_length(contact_name) <= 120),
  phone             text not null default '' check (char_length(phone) <= 40),
  email             text not null default '' check (char_length(email) <= 200),
  location          text not null default '' check (char_length(location) <= 120),
  notes             text not null default '' check (char_length(notes) <= 4000),
  brand_color       text not null default '#0059FC' check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  -- The client's Zernio profile, made lazily the first time a page is connected.
  zernio_profile_id text unique,
  created_by        uuid,  -- auth user id of the team member who added it
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index socia_clients_name_idx on socia_clients (name);

create table socia_posts (
  id               uuid primary key default gen_random_uuid(),
  client_id        uuid not null references socia_clients(id) on delete cascade,
  caption          text not null default '' check (char_length(caption) <= 5000),
  -- [{ url, type: image|video, name }]
  media            jsonb not null default '[]' check (jsonb_typeof(media) = 'array'),
  -- The pages it goes to: [{ accountId, platform, name }]
  accounts         jsonb not null default '[]' check (jsonb_typeof(accounts) = 'array'),
  -- Null: post now (or a draft, per status).
  scheduled_at     timestamptz,
  status           text not null default 'draft'
                     check (status in ('draft', 'scheduled', 'posting', 'posted', 'partial', 'failed')),
  zernio_post_id   text unique,
  -- Per page, as Zernio reports it: [{ accountId, platform, status, url, error }]
  results          jsonb not null default '[]' check (jsonb_typeof(results) = 'array'),
  error            text,
  posted_at        timestamptz,
  created_by_name  text not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index socia_posts_client_idx on socia_posts (client_id, created_at desc);
-- Posts the refresh round still cares about.
create index socia_posts_open_idx on socia_posts (status) where status in ('scheduled', 'posting');

-- Zernio reports only *current* followers, so a daily cron keeps one row per
-- page per day to chart follower growth over time.
create table socia_follower_snapshots (
  account_id  text not null,
  client_id   uuid not null references socia_clients(id) on delete cascade,
  platform    text not null,
  day         date not null,
  followers   int  not null,
  primary key (account_id, day)
);
create index socia_follower_snapshots_client_idx on socia_follower_snapshots (client_id, day);

-- Service-role only: /api/socia verifies the caller's bearer token and does
-- every read and write with the admin client. No anon/authenticated access.
alter table socia_clients enable row level security;
alter table socia_posts enable row level security;
alter table socia_follower_snapshots enable row level security;
revoke all on table socia_clients, socia_posts, socia_follower_snapshots from anon, authenticated;
