-- Ad money back never reached the card (2026-11-29): studio_ad_refund posted a
-- 'refund', which the ledger only takes against an order (wallet_tx_shape), so
-- every call failed and rolled back while the app said "your money is back".
-- Ad money back is an 'adjustment' with its note, like the charge it undoes.

create or replace function studio_ad_refund(p_ad uuid, p_amount bigint)
returns boolean
language plpgsql
as $$
declare
  v_owner uuid;
  v_title text;
begin
  -- Once: only an ad not settled yet.
  update studio_ads set refunded = p_amount, settled_at = now() where id = p_ad and settled_at is null returning title into v_title;
  if not found then
    return false;
  end if;
  if p_amount > 0 then
    select t.owner_client_id into v_owner from tenants t join studio_ads a on a.tenant_id = t.id where a.id = p_ad;
    perform wallet_post(v_owner, 'adjustment', p_amount, null, null, 'Ad money back: ' || v_title, 'system', null, 'Aming');
  end if;
  return true;
end;
$$;

revoke all on function studio_ad_refund(uuid, bigint) from public, anon, authenticated;
grant execute on function studio_ad_refund(uuid, bigint) to service_role;

-- The ads Meta refused were charged and never given back (3 of Saniget's on
-- 2026-11-28, UGX 34,500 each): all of it back now. Nothing was spent on them.
select studio_ad_refund(id, charged) from studio_ads where status = 'failed' and settled_at is null and practice = false;
