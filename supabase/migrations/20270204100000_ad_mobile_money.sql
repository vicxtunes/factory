-- Ads paid by MTN or Airtel through HivePay (owner, 2026-11-29: "we need actual
-- money security and movement"). The payment is a mobile money collection like a
-- top-up: provider_collection_settle puts it on the owner's Aming card (deposit,
-- receipt, money checks), then the ad it was for takes it (packages/lib/ads adPaidIn).

alter table provider_collections add column studio_ad_id uuid references studio_ads (id) on delete set null;
create index provider_collections_studio_ad on provider_collections (studio_ad_id) where studio_ad_id is not null;

-- An ad waiting for its payment; given up after an hour with nothing taken.
alter table studio_ads drop constraint studio_ads_status_check;
alter table studio_ads add constraint studio_ads_status_check
  check (status in ('awaiting_payment', 'starting', 'in_review', 'running', 'paused', 'ended', 'stopped', 'rejected', 'failed'));
