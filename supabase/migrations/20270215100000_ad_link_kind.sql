-- Link ads (owner, 2026-12-06): a business promotes somewhere Aming doesn't buy
-- the ad itself — TikTok, a bio link, a WhatsApp status — and wants those people
-- to land in the same lead room as a Facebook ad. A link ad is a pinned
-- title / photo / service with a shareable address (/<slug>/ad/<id>); its first
-- message makes the visitor a lead, exactly as a Meta ad's does. It carries no
-- targeting, budget, money or Meta ad, never expires, and the ads cron never
-- follows it (settled on creation). packages/lib/ads.
alter table studio_ads add column if not exists kind text not null default 'meta'
  check (kind in ('meta', 'link'));

-- A link ad carries no money, so these are zero on it (a Meta ad still needs them positive).
alter table studio_ads drop constraint studio_ads_daily_budget_check;
alter table studio_ads add constraint studio_ads_daily_budget_check check (daily_budget >= 0);
alter table studio_ads drop constraint studio_ads_budget_check;
alter table studio_ads add constraint studio_ads_budget_check check (budget >= 0);
alter table studio_ads drop constraint studio_ads_charged_check;
alter table studio_ads add constraint studio_ads_charged_check check (charged >= 0);
