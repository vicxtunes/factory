"use server";

// Wallet server actions — the module's public API for the browser.
//
// Each action is a thin shell: check who's calling (server/identity.ts),
// call one service function, refresh the pages that show money, and turn the
// outcome into a WalletResult. Expected failures (WalletError, including the
// database's WALLET:<code> errors) come back as `{ ok: false, error }` with a
// sentence the person can act on; anything unexpected is logged and replaced
// with a generic message, so internals never reach the browser.
//
// Keep business rules out of this file — they belong in server/service.ts,
// policy.ts, and (for the money moves themselves) the database functions.

import { revalidatePath } from "next/cache";

import { WalletError } from "./server/errors";
import { requireBusinessOwner, requireClient, requireStaff, getViewer } from "./server/identity";
import * as bonus from "./server/bonus";
import * as business from "./server/business";
import * as vendorWallet from "./server/vendor";
import * as mobileMoney from "./server/mobile-money";
import * as agentWallet from "./server/agent";
import { cleanPin, pinMatches, requireUnlocked, storedPin } from "./server/pin";
import * as sending from "./server/send";
import { countAttempt, tooManyAttempts } from "@repo/lib/auth/attempts";
import * as service from "./server/service";
import * as stuck from "./server/stuck";
import * as watch from "./server/watch";
import type { MoneyAccount, MoneySource } from "./types";
import type {
  MobileMoneyCollection,
  MoneyAlert,
  OrderPaymentState,
  PaymentMethod,
  PendingDeposit,
  PendingWithdrawal,
  TopupBonus,
  TransactionHistoryFilters,
  TransactionHistoryPage,
  WalletListRow,
  WalletResult,
  WalletSummary,
  WalletView,
} from "./types";
import { requireAccountsAccess } from "@repo/lib/accounting/access";
import { getDashboardSession } from "@repo/lib/auth/session";
import { clientPath } from "@repo/lib/client-portal/paths";
import { agentOfClient } from "@repo/lib/agents/server";
import { vendors } from "@repo/lib/vendors/server";
import { studioOfCaller } from "@repo/lib/studios/server";

async function run<T>(fn: () => Promise<T>): Promise<WalletResult<T>>;
async function run(fn: () => Promise<void>): Promise<WalletResult>;
async function run<T>(fn: () => Promise<T>): Promise<{ ok: true; data?: T } | { ok: false; error: string }> {
  try {
    const data = await fn();
    return data === undefined ? { ok: true } : { ok: true, data };
  } catch (err) {
    if (err instanceof WalletError) return { ok: false, error: err.message };
    console.error("wallet action failed:", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Every page that shows a balance, a deposit or an order's paid state. */
function refreshMoneyPages() {
  for (const path of [
    clientPath(),
    clientPath("/payment"),
    clientPath("/orders"),
    "/dashboard/wallets",
    "/dashboard/transactions",
    "/dashboard/accounts/today",
  ]) {
    revalidatePath(path);
  }
}

export interface DepositInput {
  amount: number;
  method: PaymentMethod;
  reference?: string | null;
  note?: string | null;
  source: MoneySource;
}

// --- Client ----------------------------------------------------------------

export async function getMyWallet(): Promise<WalletResult<WalletView>> {
  return run(async () => service.getMyWallet(await requireClient()));
}

export async function getMyTransactionHistory(
  filters: TransactionHistoryFilters = {},
): Promise<WalletResult<TransactionHistoryPage>> {
  return run(async () => service.getMyTransactionHistory(await requireClient(), filters));
}

/** The client's phone on record, offered first when paying by mobile money. */
export async function getMyPhone(): Promise<WalletResult<string | null>> {
  return run(async () => service.getMyPhone(await requireClient()));
}

/** Balance + pending deposits only — cheap enough for the home screen. */
export async function getMyWalletSummary(): Promise<WalletResult<WalletSummary>> {
  return run(async () => service.getMyWalletSummary(await requireClient()));
}

export async function payOrderFromWallet(orderId: string): Promise<WalletResult<OrderPaymentState & { paidNow: number }>> {
  return run(async () => {
    const viewer = await requireClient();
    await requireUnlocked(viewer.id);
    const result = await service.payOrder(viewer, orderId);
    refreshMoneyPages();
    return result;
  });
}

/** "Pay from wallet" on several invoices, oldest first, as far as the balance goes. */
export async function payOrdersFromWallet(orderIds: string[]): Promise<WalletResult<{ paidNow: number; balance: number }>> {
  return run(async () => {
    const viewer = await requireClient();
    await requireUnlocked(viewer.id);
    const result = await service.payOrders(viewer, orderIds);
    refreshMoneyPages();
    return result;
  });
}

/** "Top up with mobile money": the phone is prompted for `amount`, which lands in the wallet. */
export async function topUpWithMobileMoney(amount: number, phone: string): Promise<WalletResult<MobileMoneyCollection>> {
  return run(async () => mobileMoney.startTopUp(await requireClient(), { amount, phone }));
}

/** "Pay with mobile money" on an order: prompts for what's due, or for `amount` of it. */
export async function payOrderWithMobileMoney(orderId: string, phone: string, amount?: number): Promise<WalletResult<MobileMoneyCollection>> {
  return run(async () => mobileMoney.startOrderPayment(await requireClient(), { orderId, phone, amount }));
}

/** One prompt for everything due on several invoices. */
export async function payOrdersWithMobileMoney(orderIds: string[], phone: string): Promise<WalletResult<MobileMoneyCollection>> {
  return run(async () => mobileMoney.startOrdersPayment(await requireClient(), { orderIds, phone }));
}

/** A studio pays a vendor job in by mobile money (its Business card may be empty). The owner and the Money area. */
export async function payVendorJobWithMobileMoney(jobId: string, phone: string): Promise<WalletResult<MobileMoneyCollection>> {
  return run(async () => {
    const { scope } = await studioOfCaller("money");
    return mobileMoney.startVendorJobPayment(await requireClient(), { tenantId: scope.tenantId, jobId, phone });
  });
}

/** The owner pays for an ad by MTN or Airtel (packages/lib/ads: the ad waits for it). */
export async function payAdWithMobileMoney(adId: string, phone: string): Promise<WalletResult<MobileMoneyCollection>> {
  return run(async () => {
    const { scope, access } = await studioOfCaller("catalog");
    if (!access.owner) throw new WalletError("Only the owner pays for ads.");
    return mobileMoney.startAdPayment(await requireClient(), { tenantId: scope.tenantId, adId: String(adId), phone: String(phone) });
  });
}

/** The payment screen asking how its prompt is going. Refreshes the money pages once it's through. */
export async function checkMobileMoneyPayment(collectionId: string): Promise<WalletResult<MobileMoneyCollection>> {
  return run(async () => {
    const collection = await mobileMoney.checkCollection(await requireClient(), collectionId);
    if (collection.status === "succeeded") refreshMoneyPages();
    return collection;
  });
}

// --- Client or staff -------------------------------------------------------

/** How far an order is paid. For its client, also their wallet balance. */
export async function getOrderPayment(orderId: string): Promise<WalletResult<OrderPaymentState>> {
  return run(async () => {
    const viewer = await getViewer();
    if (!viewer) throw new WalletError("Please sign in.");
    return service.getOrderPayment(viewer, orderId);
  });
}

// --- A business's owner, on their two cards ---------------------------------

/** The owner agrees to the wallet's terms (./terms.ts): their Business card comes on, and their customers can pay in the app. */
export async function acceptWalletTerms(): Promise<WalletResult> {
  return run(async () => {
    const { tenantId, owner } = await requireBusinessOwner();
    await business.acceptBusinessTerms(tenantId, owner);
    refreshMoneyPages();
    revalidatePath("/studio/wallet");
  });
}

/** Whose card a number is, masked ("Grace N."), before sending. Lookups that find nothing count toward a lockout, so numbers can't be guessed. */
export async function findAmingCard(card: string): Promise<WalletResult<{ name: string }>> {
  return run(async () => {
    const viewer = await requireClient();
    const key = `card-lookup:${viewer.id}`;
    if (await tooManyAttempts(key)) throw new WalletError("Too many card numbers that don't exist. Wait 15 minutes.");
    const clean = sending.cleanCard(card);
    const holder = clean ? await sending.cardHolder(clean) : null;
    if (!holder) {
      await countAttempt(key);
      throw new WalletError("There's no Aming card with that number. Check it and try again.");
    }
    if (holder.clientId === viewer.id) throw new WalletError("That's your own card.");
    return { name: sending.maskedName(holder.name) };
  });
}

/** Sends from their Aming card to another, with their wallet PIN every time. */
export async function sendToAmingCard(input: { card: string; amount: number; note?: string; pin: string }): Promise<WalletResult<{ balance: number; toName: string }>> {
  return run(async () => {
    const viewer = await requireClient();
    const key = `wallet-pin:${viewer.id}`;
    const locked = "Too many wrong PINs. Wait 15 minutes, or reset it with your password.";
    if (await tooManyAttempts(key)) throw new WalletError(locked);
    const stored = await storedPin(viewer.id);
    if (!stored) throw new WalletError("Set a wallet PIN first.");
    const pin = cleanPin(input.pin);
    if (!pin || !(await pinMatches(pin, stored))) throw new WalletError((await countAttempt(key)) ? locked : "Wrong PIN. Try again.");
    const card = sending.cleanCard(input.card);
    if (!card) throw new WalletError("Enter the 16-digit card number.");
    const sent = await sending.send(viewer, card, Math.round(Number(input.amount)), input.note ?? null);
    refreshMoneyPages();
    return sent;
  });
}

/** Moves `amount` off the Business card onto the owner's Aming card (never back). */
export async function moveMoneyToAmingCard(amount: number): Promise<WalletResult> {
  return run(async () => {
    const { tenantId, owner } = await requireBusinessOwner();
    await requireUnlocked(owner.id);
    await business.moveToAmingCard(tenantId, amount, owner);
    refreshMoneyPages();
    revalidatePath("/studio/wallet");
  });
}

/** Asks for `amount` from the Business card on a mobile money number; staff send it. */
export async function withdrawFromBusinessCard(amount: number, phone: string): Promise<WalletResult> {
  return run(async () => {
    const { tenantId, owner } = await requireBusinessOwner();
    await requireUnlocked(owner.id);
    await business.requestWithdrawal(tenantId, amount, phone, owner);
    refreshMoneyPages();
    revalidatePath("/studio/wallet");
  });
}

// --- Staff -----------------------------------------------------------------

export async function listWallets(): Promise<WalletResult<WalletListRow[]>> {
  return run(async () => {
    await requireStaff("view");
    return service.listWallets();
  });
}

export async function listPendingDeposits(): Promise<WalletResult<PendingDeposit[]>> {
  return run(async () => {
    await requireStaff("view");
    return service.listPendingDeposits();
  });
}

export async function getAllTransactionHistory(
  filters: TransactionHistoryFilters = {},
): Promise<WalletResult<TransactionHistoryPage>> {
  return run(async () => {
    await requireStaff("view");
    return service.getAllTransactionHistory(filters);
  });
}

export async function getClientWallet(clientId: string): Promise<WalletResult<WalletView>> {
  return run(async () => {
    await requireStaff("view");
    return service.getClientWallet(clientId);
  });
}

/** Returns the client's new balance. */
export async function confirmDeposit(paymentId: string): Promise<WalletResult<number>> {
  return run(async () => {
    const balance = await service.confirmDeposit(await requireStaff(), paymentId);
    refreshMoneyPages();
    return balance;
  });
}

export async function rejectDeposit(paymentId: string, reason: string): Promise<WalletResult> {
  return run(async () => {
    await service.rejectDeposit(await requireStaff(), paymentId, reason);
    refreshMoneyPages();
  });
}

/** Returns the client's new balance. */
export async function recordDeposit(clientId: string, input: DepositInput): Promise<WalletResult<number>> {
  return run(async () => {
    const balance = await service.recordDeposit(await requireStaff(), clientId, input);
    refreshMoneyPages();
    return balance;
  });
}

/** `amount` is signed: positive adds, negative takes away. Returns the new balance. */
export async function listMoneyAccounts(): Promise<WalletResult<MoneyAccount[]>> {
  return run(async () => {
    await requireStaff("manage", ["wallets", "invoices", "accounts", "expenses", "agents"]);
    return service.listMoneyAccounts();
  });
}

export async function adjustWallet(
  clientId: string,
  amount: number,
  reason: string,
  reverses: string | null = null,
  moneyLeftAccount: string | null = null,
): Promise<WalletResult<number>> {
  return run(async () => {
    const balance = await service.adjustWallet(await requireStaff(), clientId, amount, reason, reverses, moneyLeftAccount);
    refreshMoneyPages();
    return balance;
  });
}

/** Refund money paid for an order back to the client's wallet. `amount` null = everything paid. Returns the amount refunded. */
export async function refundOrderToWallet(
  orderId: string,
  amount: number | null,
  reason: string,
): Promise<WalletResult<number>> {
  return run(async () => {
    const refunded = await service.refundOrder(await requireStaff(), orderId, amount, reason.trim() || null);
    refreshMoneyPages();
    return refunded;
  });
}

/** Withdrawals from Business cards waiting to be sent. */
/** Businesses' and vendors' withdrawals waiting for staff or being sent, oldest first. */
export async function listPendingWithdrawals(): Promise<WalletResult<PendingWithdrawal[]>> {
  return run(async () => {
    await requireStaff("view");
    const [businesses, vendors] = await Promise.all([business.listPendingWithdrawals(), vendorWallet.listPendingVendorWithdrawals()]);
    return [...businesses, ...vendors].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  });
}

/** Approves a waiting withdrawal (`from` a Business card or a vendor's wallet): HivePay sends it to their phone. */
export async function approveWithdrawal(id: string, from: PendingWithdrawal["from"] = "business"): Promise<WalletResult> {
  return run(async () => {
    const staff = await requireStaff();
    if (from === "vendor") await vendorWallet.approveVendorWithdrawal(staff, id);
    else await business.approveWithdrawal(staff, id);
    refreshMoneyPages();
    revalidatePath(from === "vendor" ? "/vendors/wallet" : "/studio/wallet");
  });
}

/** Refuses a waiting withdrawal (they see `reason`): the money goes back on their card or wallet. */
export async function refuseWithdrawal(id: string, reason: string, from: PendingWithdrawal["from"] = "business"): Promise<WalletResult> {
  return run(async () => {
    const staff = await requireStaff();
    if (from === "vendor") await vendorWallet.refuseVendorWithdrawal(staff, id, reason);
    else await business.refuseWithdrawal(staff, id, reason);
    refreshMoneyPages();
    revalidatePath(from === "vendor" ? "/vendors/wallet" : "/studio/wallet");
  });
}

// --- A vendor's wallet ---------------------------------------------------------

/** The signed-in vendor withdraws from their wallet to their phone (their wallet PIN unlocked): staff approve it. */
export async function withdrawFromVendorWallet(amount: number, phone: string): Promise<WalletResult> {
  return run(async () => {
    const client = await requireClient();
    const vendor = await vendors.mine(client.id);
    if (!vendor) throw new WalletError("Join as a vendor first.");
    await requireUnlocked(client.id);
    await vendorWallet.requestVendorWithdrawal({ id: vendor.id, name: vendor.name, clientId: client.id }, amount, phone);
    revalidatePath("/vendors", "layout");
  });
}

// --- An agent's commission ------------------------------------------------------

/** The signed-in agent withdraws commission (their wallet PIN unlocked): the boss answers. */
export async function withdrawCommission(amount: number, to: agentWallet.WithdrawalDestination): Promise<WalletResult> {
  return run(async () => {
    const client = await requireClient();
    const agent = await agentOfClient(client.id);
    if (!agent) throw new WalletError("Sign in as an agent first.");
    await requireUnlocked(client.id);
    await agentWallet.requestAgentWithdrawal({ id: agent.id, name: agent.name, clientId: client.id }, amount, to);
    revalidatePath("/agents", "layout");
  });
}

/** Agents' withdrawals are answered by whoever manages Agents. */
function requireAgentsManager() {
  return requireStaff("manage", ["agents"]);
}

function refreshAgentPages() {
  refreshMoneyPages();
  revalidatePath("/agents", "layout");
  revalidatePath("/dashboard/agents", "layout");
}

/** Approves a waiting mobile money withdrawal: HivePay sends it. */
export async function approveAgentWithdrawal(id: string): Promise<WalletResult> {
  return run(async () => {
    await agentWallet.approveAgentWithdrawal(await requireAgentsManager(), id);
    refreshAgentPages();
  });
}

/** Refuses a waiting withdrawal (the agent sees `reason`): the money goes back on their balance. */
export async function refuseAgentWithdrawal(id: string, reason: string): Promise<WalletResult> {
  return run(async () => {
    await agentWallet.refuseAgentWithdrawal(await requireAgentsManager(), id, reason);
    refreshAgentPages();
  });
}

/** A bank withdrawal the boss sent by hand: paid, from this account, with this reference. */
export async function markAgentWithdrawalPaid(id: string, accountId: string, reference: string): Promise<WalletResult> {
  return run(async () => {
    await agentWallet.markAgentWithdrawalPaid(await requireAgentsManager(), id, accountId, reference);
    refreshAgentPages();
  });
}

/** What the money watch found that doesn't add up and no one has looked into yet. Boss and supervisors (Accounts). */
export async function getMoneyAlerts(): Promise<WalletResult<MoneyAlert[]>> {
  return run(async () => {
    await requireAccountsAccess();
    return watch.openAlerts();
  });
}

export async function resolveMoneyAlert(id: string): Promise<WalletResult> {
  return run(async () => {
    const session = await requireAccountsAccess();
    await watch.resolveAlert(id, session.fullName ?? session.email ?? "Staff");
    revalidatePath("/dashboard/accounts");
  });
}

/**
 * "Not sent, return it" on a payout HivePay never confirmed: the boss only.
 * HivePay is asked once more first; see ./server/stuck.ts.
 */
export async function returnStuckPayout(payoutId: string, alertId: string, note: string): Promise<WalletResult<"paid" | "returned">> {
  return run(async () => {
    const session = await getDashboardSession();
    if (!session?.isBoss) throw new WalletError("Only the boss can do this.");
    const outcome = await stuck.returnStuckPayout({ name: session.fullName || session.email || "The boss" }, payoutId, note);
    await watch.resolveAlert(alertId, session.fullName ?? session.email ?? "The boss");
    revalidatePath("/dashboard", "layout");
    return outcome;
  });
}

// --- Top-up bonus (Marketing) ----------------------------------------------

/** Every top-up bonus, running first. Discounts & top-up bonus: view to look, manage to change. */
export async function listTopupBonuses(): Promise<WalletResult<TopupBonus[]>> {
  return run(async () => {
    await requireStaff("view", ["discounts"]);
    return bonus.listBonuses();
  });
}

/** The running bonus, for "Add funds" (signed-in clients). */
export async function getRunningTopupBonus(): Promise<WalletResult<TopupBonus | null>> {
  return run(async () => {
    await requireClient();
    return bonus.runningBonus();
  });
}

export async function createTopupBonus(input: {
  percent: number;
  minAmount: number;
  startsAt: string | null;
  endsAt: string | null;
}): Promise<WalletResult<TopupBonus[]>> {
  return run(async () => {
    const isTime = (v: unknown) => v === null || (typeof v === "string" && !Number.isNaN(Date.parse(v)));
    if (typeof input?.percent !== "number" || typeof input.minAmount !== "number" || !isTime(input.startsAt) || !isTime(input.endsAt)) {
      throw new WalletError("Fill in the bonus, the minimum top-up and the dates.");
    }
    const { percent, minAmount, startsAt, endsAt } = input;
    await bonus.createBonus(await requireStaff("manage", ["discounts"]), { percent, minAmount, startsAt, endsAt });
    revalidatePath("/dashboard/marketing");
    return bonus.listBonuses();
  });
}

/** Ends the running bonus now, or cancels a planned one. */
export async function stopTopupBonus(id: string): Promise<WalletResult<TopupBonus[]>> {
  return run(async () => {
    if (typeof id !== "string") throw new WalletError("That bonus no longer exists.");
    await bonus.stopBonus(await requireStaff("manage", ["discounts"]), id);
    revalidatePath("/dashboard/marketing");
    return bonus.listBonuses();
  });
}
