-- Aming's own Drive (owner, 2026-12-10): office staff and designers keep the
-- factory's files in the default tenant's Drive, with no space cap (Aming pays
-- its storage directly). 2^53 - 1: no limit, and still exact in JavaScript.

create or replace function tenant_space_bytes(p_tenant uuid)
returns bigint
language sql
stable
as $$
  select case when is_default then 9007199254740991 else storage_quota_bytes + case
    when beta                                 then 51539607552  -- early access → Pro's 50 GB
    when pro_until > now() and plan = 'pro'   then 51539607552  -- +48 GB → 50 GB
    when pro_until > now() and plan = 'basic' then  8589934592  -- +8 GB  → 10 GB
    else 0
  end end
  from tenants where id = p_tenant;
$$;
