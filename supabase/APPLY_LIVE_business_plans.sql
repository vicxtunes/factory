-- ============================================================================
-- Business plans (Free / Basic / Pro) — apply once to the LIVE Supabase DB
-- via the SQL editor: https://supabase.com/dashboard/project/efefpzzuzblroydxamjq/sql/new
--
-- This is the content of migrations 20270215100000_business_plans.sql and
-- 20270216100000_beta_pro_storage.sql, made idempotent (safe to re-run), plus
-- it RECREATES the auto-trial trigger that 20270218110000_pro_trial_opt_in
-- dropped in production. Everything here is additive — no table/column is
-- dropped, no data is deleted.
-- ============================================================================
begin;

-- ---- The tier, and whether it's paid monthly or yearly ----
alter table tenants
  add column if not exists plan text not null default 'free' check (plan in ('free', 'basic', 'pro')),
  add column if not exists plan_interval text check (plan_interval in ('monthly', 'annual'));

-- Businesses with Pro now (paid or on the trial) start on the Pro tier.
update tenants set plan = 'pro', plan_interval = 'monthly'
where pro_until is not null and pro_until > now();

-- The trial a business gets when it opens is a Pro trial (now also sets plan).
create or replace function tenants_pro_trial()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'active' and new.owner_client_id is not null and new.pro_until is null then
    new.pro_until := now() + interval '14 days';
    new.pro_trial_until := new.pro_until;
    new.plan := 'pro';
    new.plan_interval := 'monthly';
  end if;
  return new;
end;
$$;

-- Recreate the trigger that pro_trial_opt_in dropped, so new businesses get the trial again.
drop trigger if exists tenants_pro_trial on tenants;
create trigger tenants_pro_trial before insert or update of status on tenants
  for each row execute function tenants_pro_trial();

-- ---- Each tier's price, per interval (per-month; a year is 12 of it) ----
create table if not exists plan_pricing (
  tier        text not null check (tier in ('basic', 'pro')),
  interval    text not null check (interval in ('monthly', 'annual')),
  price       bigint not null check (price > 0),
  updated_at  timestamptz not null default now(),
  primary key (tier, interval)
);
alter table plan_pricing enable row level security;
revoke all on table plan_pricing from anon, authenticated;

insert into plan_pricing (tier, interval, price) values
  ('basic', 'monthly', 40000),
  ('basic', 'annual',  30000),
  ('pro',   'monthly', 110000),
  ('pro',   'annual',  80000)
on conflict (tier, interval) do nothing;

-- The boss sets a tier's price for an interval; null takes it off sale.
create or replace function plan_price_set(p_tier text, p_interval text, p_price bigint)
returns void
language plpgsql
as $$
begin
  if p_price is null then
    delete from plan_pricing where tier = p_tier and interval = p_interval;
  else
    insert into plan_pricing (tier, interval, price) values (p_tier, p_interval, p_price)
    on conflict (tier, interval) do update set price = excluded.price, updated_at = now();
  end if;
end;
$$;

-- ---- Buying or renewing a plan ----
alter table pro_payments
  add column if not exists plan text check (plan in ('basic', 'pro')),
  add column if not exists plan_interval text check (plan_interval in ('monthly', 'annual'));

create or replace function plan_buy(p_tenant uuid, p_tier text, p_interval text, p_amount bigint, p_renew boolean, p_auto boolean, p_actor_id text, p_actor_name text)
returns timestamptz
language plpgsql
as $$
declare
  v_unit  bigint;
  v_total bigint;
  v_owner uuid;
  v_until timestamptz;
  v_start timestamptz;
  v_end   timestamptz;
begin
  if p_tier not in ('basic', 'pro') or p_interval not in ('monthly', 'annual') then
    raise exception 'PLAN:bad_plan';
  end if;
  select price into v_unit from plan_pricing where tier = p_tier and interval = p_interval;
  if v_unit is null then
    raise exception 'PLAN:not_for_sale';
  end if;
  v_total := case when p_interval = 'annual' then v_unit * 12 else v_unit end;
  if v_total <> p_amount then
    raise exception 'PLAN:price_changed';
  end if;
  select owner_client_id, pro_until into v_owner, v_until from tenants where id = p_tenant for update;
  if v_owner is null then
    raise exception 'PLAN:no_owner';
  end if;
  v_start := greatest(coalesce(v_until, now()), now());
  if v_start > now() + interval '62 days' then
    raise exception 'PLAN:too_far';
  end if;
  v_end := v_start + case when p_interval = 'annual' then interval '1 year' else interval '1 month' end;
  perform wallet_post(v_owner, 'adjustment', -p_amount, null, null,
    case when p_tier = 'pro' then 'Pro plan' else 'Basic plan' end || case when p_interval = 'annual' then ': 1 year' else ': 1 month' end,
    'client', p_actor_id, p_actor_name);
  update tenants set plan = p_tier, plan_interval = p_interval, pro_until = v_end, pro_auto_renew = p_renew where id = p_tenant;
  insert into pro_payments (tenant_id, client_id, amount, starts_at, ends_at, auto, actor_name, plan, plan_interval)
  values (p_tenant, v_owner, p_amount, v_start, v_end, p_auto, p_actor_name, p_tier, p_interval);
  return v_end;
end;
$$;

-- ---- Space by tier: Free 2 GB, Basic 10 GB, Pro 50 GB; beta gets Pro's space ----
create or replace function tenant_space_bytes(p_tenant uuid)
returns bigint
language sql
stable
as $$
  select storage_quota_bytes + case
    when beta                                 then 51539607552  -- early access → Pro's 50 GB
    when pro_until > now() and plan = 'pro'   then 51539607552  -- +48 GB → 50 GB
    when pro_until > now() and plan = 'basic' then  8589934592  -- +8 GB  → 10 GB
    else 0
  end
  from tenants where id = p_tenant;
$$;

revoke all on function plan_price_set(text, text, bigint) from public, anon, authenticated;
revoke all on function plan_buy(uuid, text, text, bigint, boolean, boolean, text, text) from public, anon, authenticated;
grant execute on function plan_price_set(text, text, bigint) to service_role;
grant execute on function plan_buy(uuid, text, text, bigint, boolean, boolean, text, text) to service_role;

commit;

-- Sanity check (optional): tier spread after running
-- select plan, count(*) from tenants where status = 'active' group by plan order by plan;
