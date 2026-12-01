// Wallet rules and limits, in one place. Pure; safe on client and server,
// so forms can check input before sending it and the server re-checks the
// same rules before touching money.

import type { BusinessEntryKind, MoneyAccountKind, PaymentMethod, PaymentStatus, WalletEntryKind } from "./types";

/** Smallest deposit a client can report (UGX). Stops typos like "5" for 5,000. */
export const MIN_DEPOSIT = 1_000;
/** Largest single deposit (UGX). A sanity cap on typos, not a business limit; raise if needed. */
export const MAX_DEPOSIT = 100_000_000;
/** Aming's share of every customer payment collected for a business. The database takes it (provider_collection_settle()); this only words it. */
export const COLLECTION_FEE_PERCENT = 5;
/** A withdrawal from a Business card (UGX) goes out through HivePay, within its limits per payout. */
export const MIN_WITHDRAWAL = 500;
// HivePay sends at most 5,000,000, and Aming sends its charge on top (owner, 2026-11-14): up to 9,200 at the top.
export const MAX_WITHDRAWAL = 4_990_000;
/** Largest single staff adjustment (UGX), either direction. */
export const MAX_ADJUSTMENT = 100_000_000;

export const MAX_REFERENCE_LENGTH = 100;
export const MAX_NOTE_LENGTH = 500;
/** Reasons are required for rejections and adjustments; this short means "wrote something real". */
export const MIN_REASON_LENGTH = 3;

/** How many history rows a wallet screen loads. */
export const HISTORY_LIMIT = 100;

/** Methods a person can pick when reporting or recording a deposit. `card` only comes from a provider. */
export const MANUAL_METHODS: PaymentMethod[] = ["mobile_money", "bank_transfer", "cash", "other"];

/**
 * Staff recording money they received: mobile money needs its transaction ID,
 * so every entry can be found on the mobile money statement.
 */
export function checkReference(method: PaymentMethod, reference: string | null | undefined): string | null {
  return method === "mobile_money" && !reference?.trim() ? "Enter the mobile money transaction ID." : null;
}

/**
 * What staff must say about money they record by hand, or null when it's
 * complete. The database checks the same (money_check_source). `today` is the
 * business's date, YYYY-MM-DD.
 */
export function checkMoneySource(
  input: {
    method: PaymentMethod;
    reference?: string | null;
    senderName?: string | null;
    senderPhone?: string | null;
    receivedOn?: string | null;
    accountId?: string | null;
  },
  today: string,
): string | null {
  if (!input.senderName?.trim()) return "Say who sent the money.";
  if (input.method === "mobile_money" && !input.senderPhone?.trim()) return "Enter the phone number the money came from.";
  const referenceError = checkReference(input.method, input.reference);
  if (referenceError) return referenceError;
  if (input.method === "bank_transfer" && !input.reference?.trim()) return "Enter the bank reference.";
  if (!input.receivedOn) return "Enter the day the money arrived.";
  if (input.receivedOn > today) return "The day the money arrived can't be in the future.";
  if (!input.accountId) return "Choose which account the money went into.";
  return null;
}

/** Which account money received by this method usually goes into. */
export function accountKindFor(method: PaymentMethod): MoneyAccountKind {
  if (method === "cash") return "cash";
  if (method === "mobile_money") return "mobile_money";
  return "bank";
}

export const METHOD_LABELS: Record<PaymentMethod | "wallet", string> = {
  mobile_money: "Mobile money",
  bank_transfer: "Bank transfer / deposit",
  cash: "Cash",
  card: "Card",
  other: "Other",
  wallet: "Wallet",
};

export function paymentMethodLabel(method: PaymentMethod | "wallet" | null | undefined, fallback = "Payment received"): string {
  if (!method) return fallback;
  if (method === "wallet") return "Wallet";
  return METHOD_LABELS[method] ?? fallback;
}

export const STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "Waiting for confirmation",
  succeeded: "Confirmed",
  failed: "Not confirmed",
  cancelled: "Withdrawn",
};

export const ENTRY_LABELS: Record<WalletEntryKind, string> = {
  deposit: "Deposit",
  order_payment: "Order payment",
  refund: "Refund",
  adjustment: "Adjustment",
  transfer: "Card transfer",
  bonus: "Bonus",
  send: "Card to card",
};

export const BUSINESS_ENTRY_LABELS: Record<BusinessEntryKind, string> = {
  customer_payment: "Customer payment",
  fee: "Aming fee",
  transfer_in: "From Aming card",
  transfer_out: "To Aming card",
  withdrawal: "Withdrawal",
  withdrawal_returned: "Withdrawal returned",
  vendor_payment: "Vendor job, held by Aming",
  vendor_refund: "Vendor job refunded",
};

/** A whole, positive shilling amount within [min, max], or an error sentence. */
export function checkAmount(
  value: number,
  { min, max, label = "Amount" }: { min: number; max: number; label?: string },
): string | null {
  if (!Number.isFinite(value) || !Number.isInteger(value)) return `${label} must be a whole number of shillings.`;
  if (value < min) return `${label} must be at least ${min.toLocaleString("en-UG")}.`;
  if (value > max) return `${label} can't be more than ${max.toLocaleString("en-UG")}.`;
  return null;
}

/** Trimmed text capped at `max`, or null when empty. */
export function cleanText(value: string | null | undefined, max: number): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/** A required reason (rejection, adjustment), or null when it's too short to mean anything. */
export function cleanReason(value: string | null | undefined): string | null {
  const text = cleanText(value, MAX_NOTE_LENGTH);
  return text && text.length >= MIN_REASON_LENGTH ? text : null;
}

// --- Mobile money through the provider (HivePay) ----------------------------

/** What one mobile money prompt can collect (UGX) — HivePay's limits. HivePay takes its fee from what it pays us; the client is charged just the amount. */
export const MOBILE_MONEY_MIN = 500;
export const MOBILE_MONEY_MAX = 5_000_000;

export type MobileNetwork = "mtn" | "airtel";

/** Uganda mobile prefixes (after +256) by network. */
const NETWORK_PREFIXES: Record<MobileNetwork, string[]> = {
  mtn: ["76", "77", "78", "79"],
  airtel: ["70", "74", "75"],
};

/** The network a stored number (+2567XXXXXXXX) is on, or null when it isn't an MTN / Airtel Uganda number. */
export function networkOfPhone(stored: string | null | undefined): MobileNetwork | null {
  const m = /^\+256(\d{2})\d{7}$/.exec(stored ?? "");
  if (!m) return null;
  return (Object.keys(NETWORK_PREFIXES) as MobileNetwork[]).find((n) => NETWORK_PREFIXES[n].includes(m[1])) ?? null;
}

/** "+256703360688" → "0703 360 688". */
export function localPhone(stored: string): string {
  const d = stored.replace(/^\+256/, "0");
  return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
}

/** Why `amount` can't be collected by mobile money, or null when it can. */
export function checkMobileMoneyAmount(amount: number): string | null {
  const basic = checkAmount(amount, { min: 1, max: Number.MAX_SAFE_INTEGER });
  if (basic) return basic;
  if (amount < MOBILE_MONEY_MIN) return `Mobile money payments start at ${MOBILE_MONEY_MIN.toLocaleString("en-UG")}.`;
  if (amount > MOBILE_MONEY_MAX) {
    return `Mobile money can take up to ${MOBILE_MONEY_MAX.toLocaleString("en-UG")} at a time. Pay in parts or by bank.`;
  }
  return null;
}

/** The fields of an order that decide whether it can be paid. */
export interface PayableOrder {
  approval_status: string;
  cancelled_at: string | null;
}

/**
 * Whether an order can take a payment at all: confirmed (the client approved
 * the quote, or staff created it) and not cancelled. The price must also be
 * known — checked separately, since it may come from the catalog.
 */
export function isOrderPayable(order: PayableOrder): boolean {
  return order.approval_status === "approved" && !order.cancelled_at;
}

/** What a money move answers while the wallet is locked (server/pin.ts); the browser asks for the PIN when it sees it. */
export const PIN_NEEDED = "Enter your wallet PIN first.";

/** Problems with a new top-up bonus, as sentences; empty when it's fine. */
export function validateTopupBonus(input: { percent: number; minAmount: number; startsAt: string | null; endsAt: string | null }, now: Date): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(input.percent) || input.percent < 1 || input.percent > 100) errors.push("The bonus is a whole percent from 1 to 100.");
  if (!Number.isInteger(input.minAmount) || input.minAmount < 0) errors.push("The minimum top-up must be a whole amount, 0 or more.");
  const starts = input.startsAt ? Date.parse(input.startsAt) : now.getTime();
  if (Number.isNaN(starts)) errors.push("The start date isn't a valid date.");
  if (input.endsAt) {
    const ends = Date.parse(input.endsAt);
    if (Number.isNaN(ends)) errors.push("The end date isn't a valid date.");
    else if (ends <= starts) errors.push("It has to end after it starts.");
    else if (ends <= now.getTime()) errors.push("The end date is already past.");
  }
  return errors;
}
