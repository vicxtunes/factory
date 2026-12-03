-- Beta cohort (owner, 2026-12-04): the businesses that get new features
-- (Messages, Social Media) before they're released to the public. Replaces the
-- hardcoded TRYING lists in packages/lib/business-messages/server.ts and
-- social/server.ts, so Aming adds or removes a beta business from the studio
-- admin without a code deploy. Read by isBeta (packages/lib/beta/server.ts),
-- toggled by setStudioBeta (packages/lib/beta/actions.ts) on the studio page.

alter table tenants add column beta boolean not null default false;

-- The two studios already trying the features (Saniget Multimedia, Dementa Studios).
update tenants set beta = true
where id in ('7363e5a4-c8f2-4f02-9c63-9edf89f1e726', 'f96d806b-1bb8-4c27-9f10-8d99c8b80a2a');
