-- Assistant questions (owner, 2026-12-03): when a lead asks something Alexis
-- can't answer from the business's facts, catalogue or taught knowledge, she
-- collects the question for the team (packages/lib/business-messages). The
-- owner answers it in Train Alexis → Questions; the answer goes back to the
-- lead's chat and is saved as knowledge (assistant_knowledge) so she knows it
-- next time. Raised in sales.ts (ask_studio tool), answered in training.ts.

create table assistant_questions (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants(id) on delete cascade,
  -- The lead's chat the answer goes back to; null if the chat is gone.
  chat_id       uuid references business_chats(id) on delete set null,
  customer_name text,
  question      text not null check (char_length(question) between 1 and 600),
  answer        text check (char_length(answer) between 1 and 2000),
  -- 'open': waiting for the team. 'answered': owner replied. 'dismissed': skipped.
  status        text not null default 'open' check (status in ('open', 'answered', 'dismissed')),
  created_at    timestamptz not null default now(),
  answered_at   timestamptz
);

create index assistant_questions_tenant on assistant_questions (tenant_id, status, created_at);

alter table assistant_questions enable row level security;
