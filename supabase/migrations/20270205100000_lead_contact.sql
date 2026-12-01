-- Leads start without a name or phone (owner, 2026-12-01): Alexis asks for them in the chat.
-- What the person shared is kept on the lead; it's also put on the client unless that number
-- already belongs to another of the business's clients.
alter table public.business_leads
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists contact_at timestamptz;
