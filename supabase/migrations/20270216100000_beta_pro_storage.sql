-- Beta keeps Pro storage (owner, 2026-12-07): the beta flag is an early-access
-- override that grants Pro-level access (packages/lib/beta, mirrored by
-- effectiveTier). Every feature gate already honours it through tierOf, but
-- tenant_space_bytes only looked at the paid plan, so a beta tester got Pro's
-- features on 2 GB of space. Grant them Pro's space too, so beta is Pro
-- everywhere.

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
