import "server-only";

// Send money from one Aming card to another by its card number (owner, 2026-12-01). The person
// sees whose card it is (masked) before sending, confirms with their wallet PIN every time, and
// the database moves it in one step (wallet_send, migration 20270206100000): limits UGX 500 to
// 2,000,000 a send and 2,000,000 a day per card. Both sides are told. It stays Aming money.

import { notifyActor } from "@repo/lib/push/send";
import { createAdminClient } from "@repo/lib/supabase/admin";

import { throwDbError, WalletError } from "./errors";
import type { ClientViewer } from "./identity";

const formatUgx = (n: number) => `UGX ${Math.round(n).toLocaleString("en-UG")}`;

/** A card number as typed ("9256 1234 …"): its 16 digits, or null. */
export function cleanCard(input: unknown): string | null {
  const digits = String(input ?? "").replace(/\D/g, "");
  return /^9256\d{12}$/.test(digits) ? digits : null;
}

/** "Grace Nakato" → "Grace N.": enough to recognise, not to read someone's full name off a number. */
export function maskedName(name: string): string {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]!.toUpperCase()}.` : first;
}

export async function cardHolder(card: string): Promise<{ clientId: string; name: string } | null> {
  const { data, error } = await createAdminClient().rpc("wallet_card_holder", { p_card: card });
  if (error) throwDbError(error);
  const row = ((data ?? []) as { client_id: string; name: string }[])[0];
  return row ? { clientId: row.client_id, name: row.name } : null;
}

export async function send(viewer: ClientViewer, card: string, amount: number, note: string | null): Promise<{ balance: number; toName: string }> {
  if (!Number.isInteger(amount)) throw new WalletError("Enter a whole amount.");
  const { data, error } = await createAdminClient().rpc("wallet_send", { p_from: viewer.id, p_card: card, p_amount: amount, p_note: note?.trim().slice(0, 140) || null, p_actor_name: viewer.name });
  if (error) throwDbError(error);
  const out = data as { from_tx: string; balance: number; to: string; to_name: string };
  const shown = formatUgx(amount);
  await Promise.all([
    notifyActor({ type: "client", id: out.to }, { title: `You received ${shown}`, body: `From ${viewer.name} to your Aming card.${note ? ` "${note.trim().slice(0, 80)}"` : ""}`, url: "/payment" }).catch(() => {}),
    notifyActor({ type: "client", id: viewer.id }, { title: `You sent ${shown}`, body: `To ${maskedName(out.to_name)}. ${formatUgx(Number(out.balance))} left on your Aming card.`, url: "/payment" }).catch(() => {}),
  ]);
  await watchSend(viewer, out.from_tx, amount, out.to_name).catch((err) => console.error("wallet send watch failed:", err));
  return { balance: Number(out.balance), toName: maskedName(out.to_name) };
}

/** Big sends (UGX 1,000,000 or more) and many in an hour (5 or more) raise a money alert for staff with Accounts. */
async function watchSend(viewer: ClientViewer, fromTx: string, amount: number, toName: string): Promise<void> {
  const { count } = await createAdminClient().from("wallet_sends").select("id", { count: "exact", head: true }).eq("from_client", viewer.id).gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  const many = (count ?? 0) >= 5;
  if (amount < 1_000_000 && !many) return;
  const { insertMoneyAlerts } = await import("./repository");
  const { moneyAlert } = await import("./notifier");
  const detail = `${viewer.name} sent ${formatUgx(amount)} to ${toName} from their Aming card${many ? `, their ${count}th send in an hour` : ""}.`;
  const [row] = await insertMoneyAlerts([{ kind: "unusual_send", ledger_id: fromTx, collection_id: null, withdrawal_id: null, amount, phone: null, detail }]);
  if (row) await moneyAlert(row);
}
