-- Default accounts for a business's books (owner, 2026-12-09): a business used
-- to open its books to no accounts of its own and had to add Cash, Bank and
-- Mobile Money by hand before it could record anything. Now the standard three
-- are there from the start; the owner's Aming card already shows on its own.
-- Seeded the first time the books are opened, for a business that has none yet
-- (one that already set its accounts up is left untouched). opening_on is the
-- day the business was created, so all of its history counts towards a balance.

create function business_book_setup(p_tenant uuid)
returns void
language plpgsql
set search_path = public
as $$
begin
  -- One seeding even if two requests open the books at once.
  perform pg_advisory_xact_lock(hashtext('business_book_setup:' || p_tenant::text));
  if exists (select 1 from business_book_accounts where tenant_id = p_tenant) then
    return;
  end if;
  insert into business_book_accounts (tenant_id, name, kind, opening_balance, opening_on)
  select p_tenant, d.name, d.kind, 0, coalesce((select created_at::date from tenants where id = p_tenant), current_date)
    from (values ('Cash', 'cash'), ('Bank', 'bank'), ('Mobile Money', 'mobile_money')) as d(name, kind);
end;
$$;

revoke all on function business_book_setup(uuid) from public, anon, authenticated;
grant execute on function business_book_setup(uuid) to service_role;
