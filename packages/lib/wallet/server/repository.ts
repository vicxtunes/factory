import "server-only";

import { randomUUID } from "node:crypto";

// All reads of the wallet tables and every call to the wallet's database
// functions. No rules here — those live in service.ts / policy.ts and, for
// the money moves themselves, in the database functions (see the wallet
// migration), which do their own locking and checks.

import { createAdminClient } from "@repo/lib/supabase/admin";
import { selectByIds } from "@repo/lib/supabase/by-ids";
import { resolveTenantScope } from "@repo/lib/tenancy/server/resolve";

import type { MoneyAccount, MoneyAlertKind, MoneySource, PaymentMethod, PaymentStatus, TransactionHistoryKind, WalletCard, WalletEntryKind } from "../types";
import { WalletError, throwDbError } from "./errors";
import type { WalletActor } from "./identity";

export interface PaymentRow {
  id: string;
  client_id: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  provider: string | null;
  provider_ref: string | null;
  reference: string | null;
  note: string | null;
  order_id: string | null;
  created_by_type: "client" | "dashboard_user" | "system";
  created_by_id: string | null;
  created_by_name: string;
  resolved_by_name: string | null;
  resolved_at: string | null;
  failure_reason: string | null;
  created_at: string;
}

export interface EntryRow {
  id: string;
  client_id: string;
  kind: WalletEntryKind;
  amount: number;
  balance_after: number;
  payment_id: string | null;
  order_id: string | null;
  note: string | null;
  actor_name: string;
  created_at: string;
  order: { order_no: string } | null;
  payment: { method: PaymentMethod; reference: string | null } | null;
}

const PAYMENT_COLUMNS =
  "id, client_id, amount, currency, method, status, provider, provider_ref, reference, note, order_id, created_by_type, created_by_id, created_by_name, resolved_by_name, resolved_at, failure_reason, created_at";

function actorArgs(actor: WalletActor) {
  return { p_actor_type: actor.type, p_actor_id: actor.id, p_actor_name: actor.name };
}

// bigint columns come back from PostgREST as numbers (or strings for very
// large values); normalise so callers always get numbers.
function num(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function normalisePayment(row: PaymentRow): PaymentRow {
  return { ...row, amount: num(row.amount) };
}

// --- Reads -----------------------------------------------------------------

export async function getBalance(clientId: string): Promise<{ balance: number; currency: string; updatedAt: string | null }> {
  const { data, error } = await createAdminClient()
    .from("wallets")
    .select("balance, currency, updated_at")
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) throwDbError(error);
  // No row yet = nothing ever deposited.
  return { balance: num(data?.balance), currency: data?.currency ?? "UGX", updatedAt: data?.updated_at ?? null };
}

/** The client's Aming card, opening their wallet if this is its first look (the number comes with it). */
export async function walletCard(clientId: string): Promise<WalletCard> {
  const db = createAdminClient();
  const opened = await db.from("wallets").upsert({ client_id: clientId }, { onConflict: "client_id", ignoreDuplicates: true });
  if (opened.error) throwDbError(opened.error);
  const { data, error } = await db
    .from("wallets")
    .select("card_number, created_at")
    .eq("client_id", clientId)
    .single<{ card_number: string; created_at: string }>();
  if (error) throwDbError(error);
  return { number: data.card_number, since: data.created_at };
}

export async function listEntries(clientId: string, limit: number): Promise<EntryRow[]> {
  const { data, error } = await createAdminClient()
    .from("wallet_transactions")
    .select(
      "id, client_id, kind, amount, balance_after, payment_id, order_id, note, actor_name, created_at, order:orders (order_no), payment:payments (method, reference)",
    )
    .eq("client_id", clientId)
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<EntryRow[]>();
  if (error) throwDbError(error);
  return (data ?? []).map((r) => ({ ...r, amount: num(r.amount), balance_after: num(r.balance_after) }));
}

export async function listPayments(
  clientId: string,
  statuses: PaymentStatus[],
  limit: number,
): Promise<PaymentRow[]> {
  const { data, error } = await createAdminClient()
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("client_id", clientId)
    .in("status", statuses)
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<PaymentRow[]>();
  if (error) throwDbError(error);
  return (data ?? []).map(normalisePayment);
}

export async function getPayment(paymentId: string): Promise<PaymentRow | null> {
  const { data, error } = await createAdminClient()
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("id", paymentId)
    .maybeSingle<PaymentRow>();
  if (error) throwDbError(error);
  return data ? normalisePayment(data) : null;
}

export async function listPendingPayments(): Promise<(PaymentRow & { client: { name: string; phone: string | null } | null })[]> {
  const { data, error } = await createAdminClient()
    .from("payments")
    .select(`${PAYMENT_COLUMNS}, client:clients (name, phone)`)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .returns<(PaymentRow & { client: { name: string; phone: string | null } | null })[]>();
  if (error) throwDbError(error);
  return (data ?? []).map((r) => ({ ...r, amount: num(r.amount) }));
}

export async function listWallets(): Promise<{ client_id: string; balance: number; updated_at: string }[]> {
  const { data, error } = await createAdminClient()
    .from("wallets")
    .select("client_id, balance, updated_at")
    .order("updated_at", { ascending: false });
  if (error) throwDbError(error);
  return (data ?? []).map((r) => ({ ...r, balance: num(r.balance) }));
}

/** How much has been paid (net of refunds) for each of these orders. Orders with nothing paid are absent. */
export async function paidByOrder(orderIds: string[]): Promise<Record<string, number>> {
  if (!orderIds.length) return {};
  const admin = createAdminClient();
  const [ledger, receipts] = await Promise.all([
    selectByIds(orderIds, (batch) => admin.from("wallet_transactions").select("order_id, amount").in("order_id", batch).order("id")),
    selectByIds(orderIds, (batch) => admin.from("order_payment_receipts").select("order_id, amount_applied").in("order_id", batch).order("id")),
  ]);
  if (ledger.error) throwDbError(ledger.error);
  if (receipts.error) throwDbError(receipts.error);

  const paid: Record<string, number> = {};
  for (const row of ledger.data ?? []) {
    // order_payment rows are negative, refunds positive (see wallet_order_paid).
    paid[row.order_id as string] = (paid[row.order_id as string] ?? 0) - num(row.amount);
  }
  for (const row of receipts.data ?? []) {
    paid[row.order_id as string] = (paid[row.order_id as string] ?? 0) + num(row.amount_applied);
  }
  return paid;
}

export interface OrderLedgerRow {
  id: string;
  kind: "order_payment" | "refund";
  amount: number;
  payment_id: string | null;
  note: string | null;
  actor_name: string;
  created_at: string;
  payment: { method: PaymentMethod; reference: string | null } | null;
  amount_received?: number;
  amount_wallet_credit?: number;
  amount_physically_refunded?: number;
}

interface OrderReceiptRow {
  id: string;
  order_id: string;
  client_id: string;
  amount_received: number;
  amount_applied: number;
  amount_wallet_credit: number;
  amount_physically_refunded: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  actor_name: string;
  created_at: string;
}

interface TransactionHistoryRow {
  id: string;
  client_id: string;
  client_name: string;
  client_phone: string | null;
  order_id: string | null;
  order_no: string | null;
  kind: TransactionHistoryKind;
  amount: number;
  method: PaymentMethod | "wallet" | null;
  status: PaymentStatus;
  reference: string | null;
  note: string | null;
  failure_reason: string | null;
  actor_name: string;
  created_at: string;
  balance_after: number | null;
}

export async function listTransactionHistory(input: {
  clientId: string | null;
  search: string | null;
  kind: TransactionHistoryKind | null;
  status: PaymentStatus | null;
  offset: number;
  limit: number;
}): Promise<TransactionHistoryRow[]> {
  const result = await createAdminClient().rpc("wallet_transaction_history", {
    p_client: input.clientId,
    p_search: input.search,
    p_kind: input.kind,
    p_status: input.status,
    p_offset: input.offset,
    p_limit: input.limit,
  });
  if (result.error) throwDbError(result.error);

  const rows = (result.data ?? []) as TransactionHistoryRow[];
  return rows.map((row) => ({
    ...row,
    amount: num(row.amount),
    balance_after: row.balance_after == null ? null : num(row.balance_after),
  }));
}

/** Every ledger row for one order (payments and refunds), oldest first. */
export async function listOrderLedger(orderId: string): Promise<OrderLedgerRow[]> {
  const admin = createAdminClient();
  const [ledger, receipts] = await Promise.all([
    admin
      .from("wallet_transactions")
      .select("id, kind, amount, payment_id, note, actor_name, created_at, payment:payments (method, reference)")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true })
      .returns<OrderLedgerRow[]>(),
    admin
      .from("order_payment_receipts")
      .select("id, order_id, client_id, amount_received, amount_applied, amount_wallet_credit, amount_physically_refunded, method, reference, note, actor_name, created_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true })
      .returns<OrderReceiptRow[]>(),
  ]);
  if (ledger.error) throwDbError(ledger.error);
  if (receipts.error) throwDbError(receipts.error);

  const legacyRows = (ledger.data ?? []).map((row) => ({ ...row, amount: num(row.amount) }));
  const receiptRows = (receipts.data ?? []).map((row): OrderLedgerRow => ({
    id: row.id,
    kind: "order_payment",
    amount: -num(row.amount_applied),
    payment_id: null,
    note: row.note,
    actor_name: row.actor_name,
    created_at: row.created_at,
    payment: { method: row.method, reference: row.reference },
    amount_received: num(row.amount_received),
    amount_wallet_credit: num(row.amount_wallet_credit),
    amount_physically_refunded: num(row.amount_physically_refunded),
  }));
  return [...legacyRows, ...receiptRows].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

// --- Writes ----------------------------------------------------------------

export async function insertPayment(input: {
  clientId: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  orderId?: string | null;
  provider?: string | null;
  providerRef?: string | null;
  createdBy: WalletActor;
}): Promise<PaymentRow> {
  const { data, error } = await createAdminClient()
    .from("payments")
    .insert({
      client_id: input.clientId,
      amount: input.amount,
      method: input.method,
      reference: input.reference,
      note: input.note,
      order_id: input.orderId ?? null,
      provider: input.provider ?? null,
      provider_ref: input.providerRef ?? null,
      created_by_type: input.createdBy.type,
      created_by_id: input.createdBy.id,
      created_by_name: input.createdBy.name,
    })
    .select(PAYMENT_COLUMNS)
    .single<PaymentRow>();
  if (error) throwDbError(error);
  return normalisePayment(data);
}

export async function settlePayment(
  paymentId: string,
  actor: WalletActor,
): Promise<{ alreadySettled: boolean; appliedToOrder: number; balance: number }> {
  const { data, error } = await createAdminClient().rpc("wallet_settle_payment", {
    p_payment: paymentId,
    ...actorArgs(actor),
  });
  if (error) throwDbError(error);
  const result = data as { already_settled: boolean; applied_to_order?: number; balance: number };
  return {
    alreadySettled: result.already_settled,
    appliedToOrder: num(result.applied_to_order),
    balance: num(result.balance),
  };
}

const sourceArgs = (source: MoneySource) => ({
  p_sender_name: source.senderName,
  p_sender_phone: source.senderPhone ?? null,
  p_received_on: source.receivedOn,
  p_account: source.accountId,
});

/** A deposit staff received, waiting to be settled, with where it came from. */
export async function insertSourcedDeposit(input: {
  clientId: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  source: MoneySource;
  actor: WalletActor;
}): Promise<string> {
  const { data, error } = await createAdminClient().rpc("money_record_deposit", {
    p_client: input.clientId,
    p_amount: input.amount,
    p_method: input.method,
    p_reference: input.reference,
    p_note: input.note,
    ...sourceArgs(input.source),
    ...actorArgs(input.actor),
  });
  if (error) throwDbError(error);
  return data as string;
}

export async function recordOrderReceipt(input: {
  orderId: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  excessDisposition: "wallet" | "physical_refund" | null;
  source: MoneySource;
  actor: WalletActor;
}): Promise<{ applied: number; toWallet: number; physicallyRefunded: number; balance: number }> {
  const { data, error } = await createAdminClient().rpc("money_record_order_receipt", {
    p_receipt: randomUUID(),
    p_order: input.orderId,
    p_amount: input.amount,
    p_method: input.method,
    p_reference: input.reference,
    p_note: input.note,
    p_excess_disposition: input.excessDisposition,
    ...sourceArgs(input.source),
    ...actorArgs(input.actor),
  });
  if (error) throwDbError(error);
  const result = data as {
    applied: number;
    wallet_credit: number;
    physically_refunded: number;
    balance: number;
  };
  return {
    applied: num(result.applied),
    toWallet: num(result.wallet_credit),
    physicallyRefunded: num(result.physically_refunded),
    balance: num(result.balance),
  };
}

export async function closePayment(
  paymentId: string,
  status: "failed" | "cancelled",
  reason: string | null,
  actor: WalletActor,
): Promise<void> {
  const { error } = await createAdminClient().rpc("wallet_close_payment", {
    p_payment: paymentId,
    p_status: status,
    p_reason: reason,
    ...actorArgs(actor),
  });
  if (error) throwDbError(error);
}

export async function payOrder(
  clientId: string,
  orderId: string,
  actor: WalletActor,
): Promise<{ paidNow: number; balance: number }> {
  const { data, error } = await createAdminClient().rpc("wallet_pay_order", {
    p_client: clientId,
    p_order: orderId,
    ...actorArgs(actor),
  });
  if (error) throwDbError(error);
  const result = data as { paid_now: number; balance: number };
  return { paidNow: num(result.paid_now), balance: num(result.balance) };
}

export async function refundOrder(
  orderId: string,
  amount: number | null,
  note: string | null,
  actor: WalletActor,
): Promise<number> {
  const { data, error } = await createAdminClient().rpc("wallet_refund_order", {
    p_order: orderId,
    p_amount: amount,
    p_note: note,
    ...actorArgs(actor),
  });
  if (error) throwDbError(error);
  return num(data);
}

export async function adjust(clientId: string, amount: number, note: string, actor: WalletActor, reverses: string | null): Promise<number> {
  const { data, error } = await createAdminClient().rpc("wallet_adjust", {
    p_client: clientId,
    p_amount: amount,
    p_note: note,
    p_reverses: reverses,
    ...actorArgs(actor),
  });
  if (error) throwDbError(error);
  return num(data);
}

/** Takes from a wallet where the money really left an account: the day book shows it as money out. */
export async function takeWithMoneyOut(clientId: string, amount: number, note: string, accountId: string, actor: WalletActor): Promise<number> {
  const { data, error } = await createAdminClient().rpc("money_wallet_take", {
    p_client: clientId,
    p_amount: amount,
    p_note: note,
    p_account: accountId,
    ...actorArgs(actor),
  });
  if (error) throwDbError(error);
  return num(data);
}

// --- Mobile money collections (provider prompts) ----------------------------

export interface CollectionRow {
  id: string;
  provider: string;
  provider_ref: string | null;
  client_id: string;
  order_id: string | null;
  /** Several orders paid by one prompt, oldest first (order_id is then null). */
  order_ids: string[] | null;
  product_request_id: string | null;
  booking_id: string | null;
  billing_document_id: string | null;
  /** A vendor job a studio paid in (packages/lib/vendors): the money is held for it. */
  vendor_job_id: string | null;
  /** When a studio customer's payment was put on its invoice (packages/lib/studio-payments). */
  applied_at: string | null;
  amount: number;
  phone: string;
  network: string | null;
  status: "pending" | "succeeded" | "failed";
  failure_reason: string | null;
  created_at: string;
  /** Once settled into the wallet: the deposit it made. */
  payment_id: string | null;
}

const COLLECTION_COLUMNS = "id, provider, provider_ref, client_id, order_id, order_ids, product_request_id, booking_id, billing_document_id, vendor_job_id, applied_at, amount, phone, network, status, failure_reason, created_at, payment_id";

function normaliseCollection(row: CollectionRow): CollectionRow {
  return { ...row, amount: num(row.amount) };
}

export async function insertCollection(input: {
  provider: string;
  clientId: string;
  orderId: string | null;
  orderIds: string[] | null;
  productRequestId: string | null;
  bookingId: string | null;
  documentId: string | null;
  vendorJobId?: string | null;
  studioAdId?: string | null;
  amount: number;
  phone: string;
  createdByName: string;
}): Promise<CollectionRow> {
  const { data, error } = await createAdminClient()
    .from("provider_collections")
    .insert({
      provider: input.provider,
      client_id: input.clientId,
      order_id: input.orderId,
      order_ids: input.orderIds,
      product_request_id: input.productRequestId,
      booking_id: input.bookingId,
      billing_document_id: input.documentId,
      vendor_job_id: input.vendorJobId ?? null,
      // Only an ad's payment names the column (migration 20270204100000), so every other payment works with or without it.
      ...(input.studioAdId ? { studio_ad_id: input.studioAdId } : {}),
      amount: input.amount,
      phone: input.phone,
      created_by_name: input.createdByName,
    })
    .select(COLLECTION_COLUMNS)
    .single<CollectionRow>();
  if (error) throwDbError(error);
  return normaliseCollection(data);
}

export async function getCollection(id: string): Promise<CollectionRow | null> {
  const { data, error } = await createAdminClient()
    .from("provider_collections")
    .select(COLLECTION_COLUMNS)
    .eq("id", id)
    .maybeSingle<CollectionRow>();
  if (error) throwDbError(error);
  return data ? normaliseCollection(data) : null;
}

/** The client's newest prompt for the same payment (an order, several orders, a studio request, or a top-up) still waiting since `since`, if any. */
export async function pendingCollection(
  clientId: string,
  target: { orderId: string | null; orderIds: string[] | null; productRequestId: string | null; bookingId: string | null; documentId: string | null; vendorJobId?: string | null; studioAdId?: string | null },
  since: Date,
): Promise<CollectionRow | null> {
  let query = createAdminClient()
    .from("provider_collections")
    .select(COLLECTION_COLUMNS)
    .eq("client_id", clientId)
    .eq("status", "pending")
    .not("provider_ref", "is", null)
    .gte("created_at", since.toISOString());
  query = target.orderId ? query.eq("order_id", target.orderId) : query.is("order_id", null);
  // The same set of orders (a top-up also has no order_id, so "is null" matters).
  query = target.orderIds ? query.contains("order_ids", target.orderIds).containedBy("order_ids", target.orderIds) : query.is("order_ids", null);
  query = target.productRequestId ? query.eq("product_request_id", target.productRequestId) : query.is("product_request_id", null);
  query = target.bookingId ? query.eq("booking_id", target.bookingId) : query.is("booking_id", null);
  query = target.documentId ? query.eq("billing_document_id", target.documentId) : query.is("billing_document_id", null);
  query = target.vendorJobId ? query.eq("vendor_job_id", target.vendorJobId) : query.is("vendor_job_id", null);
  if (target.studioAdId) query = query.eq("studio_ad_id", target.studioAdId);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(1).maybeSingle<CollectionRow>();
  if (error) throwDbError(error);
  return data ? normaliseCollection(data) : null;
}

/** Prompts that went out between `since` and `before` and are still waiting, oldest first. */
export async function pendingCollectionsBetween(since: Date, before: Date): Promise<CollectionRow[]> {
  const { data, error } = await createAdminClient()
    .from("provider_collections")
    .select(COLLECTION_COLUMNS)
    .eq("status", "pending")
    .not("provider_ref", "is", null)
    .gte("created_at", since.toISOString())
    .lt("created_at", before.toISOString())
    .order("created_at")
    .returns<CollectionRow[]>();
  if (error) throwDbError(error);
  return (data ?? []).map(normaliseCollection);
}

/** Prompts HivePay called failed since then, to ask about again (reconcileWaiting). */
export async function failedCollectionsSince(since: Date): Promise<CollectionRow[]> {
  const { data, error } = await createAdminClient()
    .from("provider_collections")
    .select(COLLECTION_COLUMNS)
    .eq("status", "failed")
    .not("provider_ref", "is", null)
    .gte("created_at", since.toISOString())
    .order("created_at")
    .returns<CollectionRow[]>();
  if (error) throwDbError(error);
  return (data ?? []).map(normaliseCollection);
}

/** The receipt a mobile money payment got on its order (it carries HivePay's reference). */
export async function orderReceiptFor(orderId: string, providerRef: string): Promise<{ receiptNo: string; token: string } | null> {
  const { data, error } = await createAdminClient()
    .from("order_receipts")
    .select("receipt_no, share_token")
    .eq("order_id", orderId)
    .eq("reference", providerRef)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throwDbError(error);
  return data ? { receiptNo: data.receipt_no as string, token: data.share_token as string } : null;
}

/** The prompt went out: keep the provider's id for it. */
export async function markCollectionSent(id: string, providerRef: string, network: string | null): Promise<void> {
  const { error } = await createAdminClient()
    .from("provider_collections")
    .update({ provider_ref: providerRef, network })
    .eq("id", id);
  if (error) throwDbError(error);
}

/**
 * A mobile money receipt staff recorded by hand on the prompt's order, for the
 * same amount, after the prompt went out, and not yet tied to another prompt:
 * most likely this very payment, recorded while the app still had it pending.
 */
export async function receiptRecordedByHand(
  row: CollectionRow,
): Promise<{ id: string; created_at: string; actor_name: string | null } | null> {
  if (!row.order_id) return null;
  const db = createAdminClient();
  const { data, error } = await db
    .from("order_payment_receipts")
    .select("id, created_at, actor_name")
    .eq("order_id", row.order_id)
    .eq("method", "mobile_money")
    .eq("amount_received", row.amount)
    // Typed in by staff; a prompt that settles on an order records its own
    // receipt (actor "system"), not always tied back to its prompt.
    .eq("actor_type", "dashboard_user")
    .is("wallet_payment_id", null)
    .gte("created_at", row.created_at)
    .order("created_at")
    .returns<{ id: string; created_at: string; actor_name: string | null }[]>();
  if (error) throwDbError(error);
  if (!data?.length) return null;
  const { data: taken, error: takenError } = await db
    .from("provider_collections")
    .select("receipt_id")
    .in("receipt_id", data.map((r) => r.id));
  if (takenError) throwDbError(takenError);
  const used = new Set((taken ?? []).map((t) => t.receipt_id));
  return data.find((r) => !used.has(r.id)) ?? null;
}

/** The prompt is the payment on this receipt: succeeded, with no money moved. Only while still pending. */
export async function matchCollectionToReceipt(id: string, receipt: { id: string; created_at: string }): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("provider_collections")
    .update({ status: "succeeded", receipt_id: receipt.id, applied_at: receipt.created_at, resolved_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (error) throwDbError(error);
  return (data ?? []).length > 0;
}

/** Only while still pending: a collection that succeeded stays succeeded. */
export async function failCollection(id: string, reason: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("provider_collections")
    .update({ status: "failed", failure_reason: reason, resolved_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending");
  if (error) throwDbError(error);
}

/** Records the money (order receipt or wallet deposit) in one transaction. Safe to call twice. */
export async function settleCollection(id: string, actorName: string): Promise<{ alreadySettled: boolean; applied: number }> {
  const { data, error } = await createAdminClient().rpc("provider_collection_settle", {
    p_collection: id,
    p_actor_name: actorName,
  });
  if (error) throwDbError(error);
  const result = data as { already_settled: boolean; applied?: number };
  return { alreadySettled: result.already_settled, applied: num(result.applied) };
}

/**
 * Takes the one turn at putting a succeeded payment on its invoice: true for
 * the caller that gets it (the webhook and the page both try).
 */
export async function claimCollectionApply(id: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("provider_collections")
    .update({ applied_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "succeeded")
    .is("applied_at", null)
    .select("id");
  if (error) throwDbError(error);
  return data.length > 0;
}

/** Gives the turn back when applying failed, so the next try can take it. */
export async function releaseCollectionApply(id: string): Promise<void> {
  const { error } = await createAdminClient().from("provider_collections").update({ applied_at: null }).eq("id", id);
  if (error) throwDbError(error);
}

/** Mobile money paid in for each studio order request (succeeded collections), by request id. */
export async function paidByProductRequest(requestIds: string[]): Promise<Record<string, number>> {
  if (!requestIds.length) return {};
  const { data, error } = await createAdminClient()
    .from("provider_collections")
    .select("product_request_id, amount")
    .in("product_request_id", requestIds)
    .eq("status", "succeeded");
  if (error) throwDbError(error);
  const paid: Record<string, number> = {};
  for (const r of data ?? []) paid[r.product_request_id as string] = (paid[r.product_request_id as string] ?? 0) + num(r.amount);
  return paid;
}

/** The receipt issued for each of these deposits (a top-up's, since 2026-11-14): its number, link token, bonus and the balance once it was in. */
export async function depositReceipts(paymentIds: string[]): Promise<Record<string, { receiptNo: string; token: string; bonus: number; walletBalance: number | null }>> {
  if (!paymentIds.length) return {};
  const { data, error } = await createAdminClient()
    .from("order_receipts")
    .select("payment_id, receipt_no, share_token, bonus, wallet_balance")
    .in("payment_id", paymentIds)
    .returns<{ payment_id: string; receipt_no: string; share_token: string; bonus: number | string; wallet_balance: number | string | null }[]>();
  if (error) throwDbError(error);
  return Object.fromEntries(
    (data ?? []).map((r) => [r.payment_id, { receiptNo: r.receipt_no, token: r.share_token, bonus: num(r.bonus), walletBalance: r.wallet_balance == null ? null : num(r.wallet_balance) }]),
  );
}

/** What's been paid in by mobile money for each of these studio bookings. */
export async function paidByBooking(bookingIds: string[]): Promise<Record<string, number>> {
  if (!bookingIds.length) return {};
  const { data, error } = await createAdminClient().from("provider_collections").select("booking_id, amount").in("booking_id", bookingIds).eq("status", "succeeded");
  if (error) throwDbError(error);
  const paid: Record<string, number> = {};
  for (const r of data ?? []) paid[r.booking_id as string] = (paid[r.booking_id as string] ?? 0) + num(r.amount);
  return paid;
}

// --- Money watch (watch.ts) ---------------------------------------------------

/**
 * Prompts since `since` that HivePay has given an answer for: settled or failed
 * ones, and pending ones older than `staleBefore` (the waiting check should
 * have settled those). What the hourly check compares with HivePay.
 */
export async function collectionsToWatch(since: Date, staleBefore: Date): Promise<(CollectionRow & { client_name: string | null })[]> {
  const { data, error } = await createAdminClient()
    .from("provider_collections")
    .select(`${COLLECTION_COLUMNS}, client:clients (name)`)
    .not("provider_ref", "is", null)
    .gte("created_at", since.toISOString())
    .or(`status.neq.pending,created_at.lt.${staleBefore.toISOString()}`)
    .order("created_at")
    .returns<(CollectionRow & { client: { name: string } | null })[]>();
  if (error) throwDbError(error);
  return (data ?? []).map(({ client, ...row }) => ({ ...normaliseCollection(row), client_name: client?.name ?? null }));
}

export interface StuckPayoutRow {
  id: string;
  amount: number;
  phone: string;
  sent_at: string;
}

/** Withdrawals (a business's, a vendor's, an agent's or the boss's own) and bill payouts still sending, sent before `before`. */
export async function payoutsSendingBefore(before: Date): Promise<StuckPayoutRow[]> {
  const db = createAdminClient();
  const [business, vendor, agent, owner, bills] = await Promise.all([
    ...["business_withdrawals", "vendor_withdrawals", "agent_withdrawals", "owner_withdrawals"].map((table) =>
      db.from(table).select("id, amount, phone, sent_at").eq("status", "sending").lt("sent_at", before.toISOString()).returns<StuckPayoutRow[]>(),
    ),
    db.from("expense_payouts").select("id, amount:sent, phone, sent_at:created_at").eq("status", "sending").lt("created_at", before.toISOString()).returns<StuckPayoutRow[]>(),
  ]);
  if (business.error) throwDbError(business.error);
  if (vendor.error) throwDbError(vendor.error);
  if (agent.error) throwDbError(agent.error);
  if (owner.error) throwDbError(owner.error);
  if (bills.error) throwDbError(bills.error);
  return [...(business.data ?? []), ...(vendor.data ?? []), ...(agent.data ?? []), ...(owner.data ?? []), ...(bills.data ?? [])].map((r) => ({ ...r, amount: num(r.amount) }));
}

export interface MoneyAlertRow {
  id: string;
  kind: MoneyAlertKind;
  collection_id: string | null;
  withdrawal_id: string | null;
  ledger_id: string | null;
  amount: number;
  phone: string | null;
  detail: string;
  created_at: string;
  resolved_at: string | null;
  resolved_by_name: string | null;
}

export interface NotInBooksRow {
  source: "adjustment" | "collection";
  id: string;
  amount: number;
  client_name: string | null;
  phone: string | null;
  by_name: string | null;
  note: string | null;
  created_at: string;
}

/** Money that got in without being recorded as received. Should be empty. */
export async function moneyNotInBooks(): Promise<NotInBooksRow[]> {
  const { data, error } = await createAdminClient().from("money_not_in_books").select("*").returns<NotInBooksRow[]>();
  if (error) throwDbError(error);
  return (data ?? []).map((r) => ({ ...r, amount: num(r.amount) }));
}

export async function listMoneyAccounts(): Promise<MoneyAccount[]> {
  const { data, error } = await createAdminClient().from("money_accounts").select("id, name, kind").order("created_at").returns<MoneyAccount[]>();
  if (error) throwDbError(error);
  return data ?? [];
}

/** Claims yesterday's late check once; null if it's done or the day's report never went out. Returns when the report was sent. */
export async function claimLateMoneyCheck(day: string): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from("money_reports")
    .update({ late_checked_at: new Date().toISOString() })
    .eq("day", day)
    .is("late_checked_at", null)
    .select("sent_at")
    .maybeSingle<{ sent_at: string }>();
  if (error) throwDbError(error);
  return data?.sent_at ?? null;
}

export type NewMoneyAlert = Pick<MoneyAlertRow, "kind" | "collection_id" | "withdrawal_id" | "amount" | "phone" | "detail"> & { ledger_id?: string | null };

/** Every alert ever raised (resolved too), as "kind:subject", so a problem is raised once. */
export async function moneyAlertKeys(): Promise<Set<string>> {
  const { data, error } = await createAdminClient().from("money_alerts").select("kind, collection_id, withdrawal_id, ledger_id");
  if (error) throwDbError(error);
  return new Set((data ?? []).map((a) => `${a.kind}:${a.collection_id ?? a.withdrawal_id ?? a.ledger_id}`));
}

export async function insertMoneyAlerts(alerts: NewMoneyAlert[]): Promise<MoneyAlertRow[]> {
  if (!alerts.length) return [];
  const { data, error } = await createAdminClient().from("money_alerts").insert(alerts).select("*").returns<MoneyAlertRow[]>();
  if (error) throwDbError(error);
  return (data ?? []).map((a) => ({ ...a, amount: num(a.amount) }));
}

/** Alerts not yet resolved, newest first. */
export async function openMoneyAlerts(): Promise<MoneyAlertRow[]> {
  const { data, error } = await createAdminClient()
    .from("money_alerts")
    .select("*")
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .returns<MoneyAlertRow[]>();
  if (error) throwDbError(error);
  return (data ?? []).map((a) => ({ ...a, amount: num(a.amount) }));
}

export async function resolveMoneyAlert(id: string, byName: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("money_alerts")
    .update({ resolved_at: new Date().toISOString(), resolved_by_name: byName })
    .eq("id", id)
    .is("resolved_at", null);
  if (error) throwDbError(error);
}

/** Takes the daily money report's turn for a day; false when it has already gone out. */
export async function claimMoneyReport(day: string): Promise<boolean> {
  const { error } = await createAdminClient().from("money_reports").insert({ day });
  if (!error) return true;
  if (error.code === "23505") return false;
  throwDbError(error);
  return false;
}

// --- Top-up bonus (migration 20261129120000) ---------------------------------

// The database's BONUS:<code> refusals, as sentences.
const BONUS_MESSAGES: Record<string, string> = {
  overlap: "Another top-up bonus already runs or is planned in that period. End or cancel it first, or choose other dates.",
  started: "This bonus has already started. It can only be ended now.",
  invalid_end: "A running bonus can only be ended now.",
};

function throwBonusError(error: { message: string }): never {
  const code = /BONUS:(\w+)/.exec(error.message)?.[1];
  if (code && BONUS_MESSAGES[code]) throw new WalletError(BONUS_MESSAGES[code]);
  throwDbError(error);
}

export interface TopupBonusRow {
  id: string;
  percent: number;
  min_amount: number;
  starts_at: string;
  ends_at: string | null;
  created_by_name: string;
}

export async function listTopupBonuses(): Promise<TopupBonusRow[]> {
  const { data, error } = await createAdminClient()
    .from("topup_bonuses")
    .select("id, percent, min_amount, starts_at, ends_at, created_by_name")
    .order("starts_at", { ascending: false })
    .returns<TopupBonusRow[]>();
  if (error) throwBonusError(error);
  return (data ?? []).map((b) => ({ ...b, min_amount: num(b.min_amount) }));
}

export async function createTopupBonus(
  input: { percent: number; minAmount: number; startsAt: string | null; endsAt: string | null },
  actor: WalletActor,
): Promise<void> {
  const { error } = await createAdminClient().rpc("topup_bonus_create", {
    p_tenant: (await resolveTenantScope()).tenantId,
    p_percent: input.percent,
    p_min_amount: input.minAmount,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_actor_id: actor.id,
    p_actor_name: actor.name,
  });
  if (error) throwBonusError(error);
}

/** Ends a running bonus now, or removes one that hasn't started. */
export async function stopTopupBonus(id: string, started: boolean, actorName: string): Promise<void> {
  const db = createAdminClient().from("topup_bonuses");
  const { error } = started
    ? await db.update({ ends_at: new Date().toISOString(), ended_by_name: actorName }).eq("id", id)
    : await db.delete().eq("id", id);
  if (error) throwBonusError(error);
}

/** The ad a mobile money payment was for, if any (read alone: only ad payments need the column). */
export async function collectionAd(collectionId: string): Promise<string | null> {
  const { data, error } = await createAdminClient().from("provider_collections").select("studio_ad_id").eq("id", collectionId).maybeSingle<{ studio_ad_id: string | null }>();
  if (error) return null;
  return data?.studio_ad_id ?? null;
}
