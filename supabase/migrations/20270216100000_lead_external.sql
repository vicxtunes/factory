-- External leads (owner, 2026-12-07): a Pro business can share an ad's "Leads
-- link" anywhere off Meta — WhatsApp status, a bio, TikTok — and those people
-- land on the same ad but are counted as external, not Meta-driven. Marked on
-- the lead when it comes in through the link (via=share). packages/lib/business-messages.
alter table business_leads add column if not exists external boolean not null default false;
