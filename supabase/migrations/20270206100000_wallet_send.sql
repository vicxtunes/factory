-- Send money from one Aming card to another by its card number (owner, 2026-12-01: "send from
-- Aming card to Aming card … to anyone in the world"). The money stays Aming money on the other
-- card (spent on Aming, never cashed out). One database step: both cards change or neither does.
-- packages/lib/wallet/server/send.ts

alter table wallet_transactions drop constraint wallet_transactions_kind_check;
alter table wallet_transactions add constraint wallet_transactions_kind_check
  check (kind in ('deposit', 'order_payment', 'refund', 'adjustment', 'transfer', 'bonus', 'send'));
alter table wallet_transactions drop constraint wallet_tx_shape;
alter table wallet_transactions add constraint wallet_tx_shape check (
  (kind = 'deposit' and amount > 0 and payment_id is not null and order_id is null) or
  (kind = 'order_payment' and amount < 0 and order_id is not null) or
  (kind = 'refund' and amount > 0 and order_id is not null) or
  (kind = 'adjustment' and order_id is null and payment_id is null and nullif(trim(note), '') is not null) or
  (kind = 'transfer' and order_id is null and payment_id is null and nullif(trim(note), '') is not null) or
  (kind = 'bonus' and amount > 0 and payment_id is not null and order_id is null) or
  (kind = 'send' and order_id is null and payment_id is null and nullif(trim(note), '') is not null)
);

-- When a PIN was changed (not first set): sending waits 24 hours after, so a stolen password that
-- resets the PIN can't empty the card before its owner hears (packages/lib/wallet/server/pin.ts).
alter table wallets add column if not exists pin_changed_at timestamptz;

-- The money watch hears about big or many sends (packages/lib/wallet/server/send.ts).
alter table money_alerts drop constraint if exists money_alerts_kind_check;
alter table money_alerts add constraint money_alerts_kind_check check (kind in (
  'paid_not_credited', 'credited_not_paid', 'possible_double', 'payout_unconfirmed', 'recorded_by_hand', 'money_not_in_books', 'unusual_send'
));

-- Each send, once: who to whom, how much, their note, and its two ledger rows.
create table wallet_sends (
  id          uuid primary key default gen_random_uuid(),
  from_client uuid not null references clients (id) on delete restrict,
  to_client   uuid not null references clients (id) on delete restrict,
  amount      bigint not null check (amount > 0),
  note        text check (char_length(note) <= 140),
  from_tx     uuid not null references wallet_transactions (id),
  to_tx       uuid not null references wallet_transactions (id),
  created_at  timestamptz not null default now(),
  check (from_client <> to_client)
);
create index wallet_sends_from_idx on wallet_sends (from_client, created_at desc);
alter table wallet_sends enable row level security;
revoke all on table wallet_sends from anon, authenticated;

-- Whose card a number is, to show before sending (null when there's none).
create or replace function wallet_card_holder(p_card text)
returns table (client_id uuid, name text)
language sql stable
set search_path = public
as $$
  select w.client_id, c.name from wallets w join clients c on c.id = w.client_id where w.card_number = p_card limit 1;
$$;

-- Sends p_amount from p_from's Aming card to the card numbered p_card.
-- Limits: UGX 500 to 2,000,000 a send, and 2,000,000 in 24 hours from one card.
create or replace function wallet_send(p_from uuid, p_card text, p_amount bigint, p_note text, p_actor_name text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_to uuid;
  v_to_name text;
  v_from_name text;
  v_sent bigint;
  v_out wallet_transactions;
  v_in wallet_transactions;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if p_amount is null or p_amount < 500 or p_amount > 2000000 then
    raise exception 'WALLET:send_amount';
  end if;
  select h.client_id, h.name into v_to, v_to_name from wallet_card_holder(p_card) h;
  if v_to is null then
    raise exception 'WALLET:no_card';
  end if;
  if v_to = p_from then
    raise exception 'WALLET:own_card';
  end if;
  if exists (select 1 from wallets where client_id = p_from and pin_changed_at > now() - interval '24 hours') then
    raise exception 'WALLET:pin_recent';
  end if;
  select name into v_from_name from clients where id = p_from;

  -- Both cards locked in one order, so two people sending to each other can't deadlock.
  perform 1 from wallets where client_id in (p_from, v_to) order by client_id for update;
  select coalesce(sum(amount), 0) into v_sent from wallet_sends where from_client = p_from and created_at > now() - interval '24 hours';
  if v_sent + p_amount > 2000000 then
    raise exception 'WALLET:send_limit';
  end if;

  v_out := wallet_post(p_from, 'send', -p_amount, null, null, left('To ' || v_to_name || coalesce(' · ' || v_note, ''), 300), 'client', p_from::text, p_actor_name);
  v_in := wallet_post(v_to, 'send', p_amount, null, null, left('From ' || v_from_name || coalesce(' · ' || v_note, ''), 300), 'client', p_from::text, p_actor_name);
  insert into wallet_sends (from_client, to_client, amount, note, from_tx, to_tx)
  values (p_from, v_to, p_amount, left(v_note, 140), v_out.id, v_in.id)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'from_tx', v_out.id, 'balance', v_out.balance_after, 'to', v_to, 'to_name', v_to_name);
end;
$$;

revoke all on function wallet_card_holder(text) from public, anon, authenticated;
revoke all on function wallet_send(uuid, text, bigint, text, text) from public, anon, authenticated;

-- A business owner's books: a send off their Aming card is money out, one onto it money in.
create or replace view business_book_lines with (security_invoker = true) as
  -- Recorded by hand.
  select e.tenant_id, 'manual'::text as source, e.id::text as source_id, e.occurred_on, e.created_at,
         e.kind as direction, e.amount, e.account_id::text as account_key, e.to_account_id::text as to_account_key,
         e.category, e.note as description, e.project_id, e.employee_id, e.actor_name
    from business_book_entries e
   where e.deleted_at is null
  union all
  -- Every receipt on its invoices: the business's sales. One paid through the
  -- system (packages/lib/studio-payments always notes it so) is on System
  -- payments; the others land by how they were paid.
  select p.tenant_id, 'invoice_payment', p.id::text, p.received_on, p.created_at,
         'in', p.amount,
         case when p.note = 'Paid in the app by mobile money.' then 'system'
              else coalesce(business_book_account_of(p.tenant_id, case p.method when 'mobile_money' then 'mobile_money' when 'bank_transfer' then 'bank' when 'card' then 'bank' else 'cash' end)::text, 'unassigned') end,
         null, 'Sales', 'Receipt ' || p.receipt_no, null::uuid, null::uuid, null
    from billing_payments p
   where p.voided_at is null
  union all
  -- System payments: the business card. Customers' payments are left out: each
  -- is the receipt above (counted once, as a sale on its invoice).
  select b.tenant_id, 'system_' || b.kind, b.id::text, (b.created_at at time zone bt.time_zone)::date, b.created_at,
         case when b.kind in ('fee', 'vendor_payment') then 'out' else 'move' end,
         abs(b.amount),
         case when b.kind in ('withdrawal_returned') then coalesce(business_book_account_of(b.tenant_id, 'mobile_money')::text, 'unassigned')
              when b.kind = 'transfer_in' then 'aming_card' else 'system' end,
         case when b.kind = 'withdrawal' then coalesce(business_book_account_of(b.tenant_id, 'mobile_money')::text, 'unassigned')
              when b.kind = 'transfer_out' then 'aming_card'
              when b.kind in ('withdrawal_returned', 'transfer_in') then 'system' end,
         case b.kind when 'fee' then 'System fees' when 'vendor_payment' then 'Vendors' end,
         b.note, j.project_id, null::uuid, b.actor_name
    from business_wallet_transactions b
    join tenants bt on bt.id = b.tenant_id
    left join vendor_jobs j on j.id = b.vendor_job_id
   where b.kind <> 'customer_payment'
  union all
  -- The owner's Aming card: topped up from their phone, spent on Aming's
  -- orders and storage. Moves to and from the business card are counted once,
  -- above.
  select t.id, 'aming_card_' || w.kind, w.id::text, (w.created_at at time zone t.time_zone)::date, w.created_at,
         case when w.kind = 'deposit' then 'move' when w.amount < 0 then 'out' else 'in' end,
         abs(w.amount),
         case when w.kind = 'deposit' then coalesce(business_book_account_of(t.id, 'mobile_money')::text, 'unassigned') else 'aming_card' end,
         case when w.kind = 'deposit' then 'aming_card' end,
         case when w.kind = 'deposit' then null
              when w.kind = 'order_payment' then 'Printing (Aming)'
              when w.kind = 'refund' then 'Refunds from Aming'
              when w.kind = 'bonus' then 'Bonus from Aming'
              when w.kind = 'send' and w.amount < 0 then 'Sent by card'
              when w.kind = 'send' then 'Received by card'
              when w.note like 'Extra storage%' then 'Storage'
              when w.amount < 0 then 'Aming' else 'Adjustments' end,
         w.note, null::uuid, null::uuid, w.actor_name
    from wallet_transactions w
    join tenants t on t.owner_client_id = w.client_id
   where w.kind <> 'transfer';

revoke all on table business_book_lines from anon, authenticated;

-- Staff's transactions list (/dashboard/transactions) shows sends too.
create or replace function public.wallet_transaction_history(p_client uuid DEFAULT NULL::uuid, p_search text DEFAULT NULL::text, p_kind text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, client_id uuid, client_name text, client_phone text, order_id uuid, order_no text, kind text, amount bigint, method text, status text, reference text, note text, failure_reason text, actor_name text, created_at timestamp with time zone, balance_after bigint)
 LANGUAGE sql
 STABLE
AS $function$
with history as (
  select
    wt.id,
    wt.client_id,
    c.name as client_name,
    c.phone as client_phone,
    coalesce(wt.order_id, excess_receipt.order_id) as order_id,
    o.order_no,
    wt.kind,
    wt.amount,
    case
      when wt.kind = 'order_payment' and wt.payment_id is null then 'wallet'::text
      when wt.kind in ('deposit', 'order_payment') and p.method is not null then p.method
      else null
    end as method,
    'succeeded'::text as status,
    p.reference,
    coalesce(wt.note, excess_receipt.note) as note,
    p.failure_reason,
    wt.actor_name,
    wt.created_at,
    wt.balance_after
  from wallet_transactions wt
  left join payments p on p.id = wt.payment_id
  left join order_payment_receipts excess_receipt on excess_receipt.wallet_payment_id = p.id
  left join clients c on c.id = wt.client_id
  left join orders o on o.id = coalesce(wt.order_id, excess_receipt.order_id)
  where (
      wt.kind in ('refund', 'adjustment', 'send')
      or (wt.kind = 'order_payment' and wt.payment_id is null)
      or (wt.kind = 'deposit' and (p.order_id is null or p.id is null))
    )
    and (p_client is null or wt.client_id = p_client)
    and (p_kind is null or wt.kind = p_kind)
    and (p_status is null or 'succeeded' = p_status)
    and (
      p_search is null
      or lower(coalesce(c.name, '') || ' ' || coalesce(c.phone, '') || ' ' || coalesce(o.order_no, '') || ' ' || coalesce(p.reference, '') || ' ' || coalesce(wt.note, '') || ' ' || coalesce(excess_receipt.note, ''))
        like '%' || lower(trim(p_search)) || '%'
    )

  union all

  select
    applied.id,
    p.client_id,
    c.name as client_name,
    c.phone as client_phone,
    p.order_id,
    o.order_no,
    'order_payment'::text as kind,
    -applied.amount as amount,
    p.method,
    'succeeded'::text as status,
    p.reference,
    p.note,
    p.failure_reason,
    applied.actor_name,
    applied.created_at,
    applied.balance_after
  from payments p
  join wallet_transactions deposit on deposit.payment_id = p.id and deposit.kind = 'deposit'
  join wallet_transactions applied on applied.payment_id = p.id and applied.kind = 'order_payment'
  left join clients c on c.id = p.client_id
  left join orders o on o.id = p.order_id
  where p.order_id is not null
    and p.status = 'succeeded'
    and (p_client is null or p.client_id = p_client)
    and (p_kind is null or p_kind = 'order_payment')
    and (p_status is null or p_status = 'succeeded')
    and (
      p_search is null
      or lower(coalesce(c.name, '') || ' ' || coalesce(c.phone, '') || ' ' || coalesce(o.order_no, '') || ' ' || coalesce(p.reference, '') || ' ' || coalesce(p.note, ''))
        like '%' || lower(trim(p_search)) || '%'
    )

  union all

  select
    deposit.id,
    p.client_id,
    c.name as client_name,
    c.phone as client_phone,
    p.order_id,
    o.order_no,
    'deposit'::text as kind,
    deposit.amount + coalesce(applied.amount, 0) as amount,
    p.method,
    'succeeded'::text as status,
    p.reference,
    coalesce(p.note, 'Excess from an order payment retained in wallet') as note,
    p.failure_reason,
    p.created_by_name as actor_name,
    deposit.created_at,
    coalesce(applied.balance_after, deposit.balance_after) as balance_after
  from payments p
  join wallet_transactions deposit on deposit.payment_id = p.id and deposit.kind = 'deposit'
  left join wallet_transactions applied on applied.payment_id = p.id and applied.kind = 'order_payment'
  left join clients c on c.id = p.client_id
  left join orders o on o.id = p.order_id
  where p.order_id is not null
    and p.status = 'succeeded'
    and deposit.amount + coalesce(applied.amount, 0) > 0
    and (p_client is null or p.client_id = p_client)
    and (p_kind is null or p_kind = 'deposit')
    and (p_status is null or p_status = 'succeeded')
    and (
      p_search is null
      or lower(coalesce(c.name, '') || ' ' || coalesce(c.phone, '') || ' ' || coalesce(o.order_no, '') || ' ' || coalesce(p.reference, '') || ' ' || coalesce(p.note, ''))
        like '%' || lower(trim(p_search)) || '%'
    )

  union all

  select
    receipt.id,
    receipt.client_id,
    c.name as client_name,
    c.phone as client_phone,
    receipt.order_id,
    o.order_no,
    'order_payment'::text as kind,
    receipt.amount_applied as amount,
    receipt.method,
    'succeeded'::text as status,
    receipt.reference,
    concat_ws('; ', nullif(receipt.note, ''), case when receipt.amount_physically_refunded > 0 then 'Excess physically returned: ' || receipt.amount_physically_refunded::text end) as note,
    null::text as failure_reason,
    receipt.actor_name,
    receipt.created_at,
    null::bigint as balance_after
  from order_payment_receipts receipt
  left join clients c on c.id = receipt.client_id
  left join orders o on o.id = receipt.order_id
  where (p_client is null or receipt.client_id = p_client)
    and (p_kind is null or p_kind = 'order_payment')
    and (p_status is null or p_status = 'succeeded')
    and (
      p_search is null
      or lower(coalesce(c.name, '') || ' ' || coalesce(c.phone, '') || ' ' || coalesce(o.order_no, '') || ' ' || coalesce(receipt.reference, '') || ' ' || coalesce(receipt.note, ''))
        like '%' || lower(trim(p_search)) || '%'
    )

  union all

  select
    p.id,
    p.client_id,
    c.name as client_name,
    c.phone as client_phone,
    p.order_id,
    o.order_no,
    case when p.order_id is null then 'deposit_report'::text else 'order_payment_report'::text end as kind,
    p.amount,
    p.method,
    p.status,
    p.reference,
    p.note,
    p.failure_reason,
    p.created_by_name as actor_name,
    p.created_at,
    null::bigint as balance_after
  from payments p
  left join clients c on c.id = p.client_id
  left join orders o on o.id = p.order_id
  where p.status in ('pending', 'failed', 'cancelled')
    and (p_client is null or p.client_id = p_client)
    and (p_kind is null or (p.order_id is null and p_kind = 'deposit_report') or (p.order_id is not null and p_kind = 'order_payment_report'))
    and (p_status is null or p.status = p_status)
    and (
      p_search is null
      or lower(coalesce(c.name, '') || ' ' || coalesce(c.phone, '') || ' ' || coalesce(o.order_no, '') || ' ' || coalesce(p.reference, '') || ' ' || coalesce(p.note, ''))
        like '%' || lower(trim(p_search)) || '%'
    )
)
select *
from history
order by created_at desc
offset coalesce(p_offset, 0)
limit coalesce(p_limit, 50);
$function$;
