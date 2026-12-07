-- The free trial is started by the owner ("Try Pro free for 14 days" on
-- /studio/pro, packages/lib/pro startTrial), not on approval (owner, 2026-12-08).
drop trigger tenants_pro_trial on tenants;
drop function tenants_pro_trial();

-- Every business that hasn't paid and isn't in the beta starts again without
-- Pro, so it can try it for the new features. Beta businesses keep theirs.
update tenants t
set pro_until = null, pro_trial_until = null, pro_notice = null
where not beta
  and not exists (select 1 from pro_payments p where p.tenant_id = t.id);
