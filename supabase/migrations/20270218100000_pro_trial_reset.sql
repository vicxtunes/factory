-- A fresh 14-day Pro trial for every open business that hasn't paid for Pro,
-- to explore the new features (owner, 2026-12-08). Never shortens a later end.
update tenants t
set pro_until = greatest(pro_until, now() + interval '14 days'),
    pro_trial_until = greatest(pro_until, now() + interval '14 days')
where status = 'active' and owner_client_id is not null
  and not exists (select 1 from pro_payments p where p.tenant_id = t.id);
