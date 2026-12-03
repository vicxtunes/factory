-- Assistant training (owner, 2026-12-03): businesses teach Alexis facts she
-- answers from, and rename her (packages/lib/assistant-training). The guided
-- survey doubles as profile completion. Fed into her prompt in
-- packages/lib/business-messages/sales.ts.

create table assistant_knowledge (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references tenants(id) on delete cascade,
  -- 'faq': owner-written Q&A. 'survey': an answer to a guided survey question
  -- that has no profile column of its own (one row per question, upserted).
  kind       text not null check (kind in ('faq', 'survey')),
  question   text not null check (char_length(question) between 1 and 300),
  answer     text not null check (char_length(answer) between 1 and 2000),
  active      boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index assistant_knowledge_tenant on assistant_knowledge (tenant_id, kind, active);
create unique index assistant_knowledge_survey on assistant_knowledge (tenant_id, question) where kind = 'survey';

-- Alexis's name per business; null means the default (assistant/core/rules.ts ASSISTANT_NAME).
alter table tenants add column assistant_name text check (char_length(assistant_name) between 1 and 40);

alter table assistant_knowledge enable row level security;
