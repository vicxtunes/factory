-- Managed ads & leads (owner, 2026-12-04): a business that can't run its own
-- ads and lead chats hands them to the Aming team with one tap. The team runs
-- the ads (packages/lib/ads, spend charged to the business's Aming card as
-- usual) and answers leads from the factory admin (packages/lib/managed). It
-- stays free; the business's value is the clients the converted leads become.
-- The business keeps control: it turns the service off any time, and only its
-- owner can turn it on or off.

-- When the owner handed ads & leads to Aming (null: not managed), and who did.
alter table tenants add column managed_at timestamptz;
alter table tenants add column managed_by uuid references clients(id) on delete set null;

-- A managed lead is one started while the business was managed (created_at >=
-- the tenant's managed_at). When it books or pays, the business's team is told
-- once that it has a new client from its managed ads; this marks that it was.
alter table business_leads add column handback_at timestamptz;
