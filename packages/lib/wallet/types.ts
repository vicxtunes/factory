// Wallet view models — what the browser receives. Pure; safe on client and
// server. Amounts are whole shillings (UGX has no minor unit).

/** Where money came from. `card` is only produced by a payment provider. */
export type PaymentMethod = "bank_transfer" | "mobile_money" | "cash" | "card" | "other";

export type PaymentStatus = "pending" | "succeeded" | "failed" | "cancelled";

/** One ledger row's type. deposit/refund add money, order_payment takes it, adjustment and transfer (to or from the Business card) are either. */
export type WalletEntryKind = "deposit" | "order_payment" | "refund" | "adjustment" | "transfer" | "bonus" | "send";
export type TransactionHistoryKind = WalletEntryKind | "deposit_report" | "order_payment_report";

export interface TransactionHistoryFilters {
  page?: number;
  search?: string;
  kind?: TransactionHistoryKind | "all";
  status?: PaymentStatus | "all";
}

export interface TransactionHistoryItem {
  id: string;
  clientId: string;
  clientName: string;
  clientPhone: string | null;
  orderId: string | null;
  orderNo: string | null;
  kind: TransactionHistoryKind;
  /** Ledger movements are signed; unconfirmed deposit reports are positive. */
  amount: number;
  method: PaymentMethod | "wallet" | null;
  status: PaymentStatus;
  reference: string | null;
  note: string | null;
  failureReason: string | null;
  actorName: string;
  createdAt: string;
  balanceAfter: number | null;
}

export interface TransactionHistoryPage {
  items: TransactionHistoryItem[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/** Money arriving from outside the wallet (see packages/lib/wallet/README.md). */
export interface WalletPayment {
  id: string;
  clientId: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  /** Null when handled by hand; a provider's name (e.g. "flutterwave") otherwise. */
  provider: string | null;
  /** What the payer gave to match it — a mobile money transaction ID, a deposit slip number… */
  reference: string | null;
  note: string | null;
  createdByType: "client" | "dashboard_user" | "system";
  createdByName: string;
  resolvedByName: string | null;
  resolvedAt: string | null;
  failureReason: string | null;
  createdAt: string;
}

/** One line of a wallet's history. */
export interface WalletEntry {
  id: string;
  kind: WalletEntryKind;
  /** Signed: positive added to the balance, negative took from it. */
  amount: number;
  balanceAfter: number;
  orderId: string | null;
  orderNo: string | null;
  paymentId: string | null;
  /** Deposit only: how the money came in. */
  method: PaymentMethod | null;
  reference: string | null;
  note: string | null;
  actorName: string;
  createdAt: string;
  /** A deposit's receipt link (top-ups since 2026-11-14 can be found from here). */
  receiptUrl: string | null;
}

/** A wallet as its owner (or staff looking at it) sees it. */
/** A wallet's card: its number for life (never a payment card's) and when it was opened. */
export interface WalletCard {
  number: string;
  since: string;
}

export interface WalletView {
  /** The client's own Aming card (their own wallet page only). */
  card?: WalletCard;
  clientId: string;
  clientName: string;
  balance: number;
  currency: string;
  /** Deposits reported but not yet confirmed — not in the balance. */
  pending: WalletPayment[];
  /** Newest first. */
  entries: WalletEntry[];
  /** Rejected or withdrawn deposits from the last while, so the client sees what happened. */
  closed: WalletPayment[];
}

/** Just enough for a balance card (e.g. on the client's home screen). */
export interface WalletSummary {
  card: WalletCard;
  balance: number;
  /** Deposits reported but not yet confirmed. */
  pendingCount: number;
  pendingAmount: number;
}

/** One row of the staff wallets list. */
export interface WalletListRow {
  clientId: string;
  clientName: string;
  phone: string | null;
  balance: number;
  pendingCount: number;
  updatedAt: string | null;
}

/** A pending deposit in the staff "to confirm" queue. */
export interface PendingDeposit extends WalletPayment {
  clientName: string;
  clientPhone: string | null;
}

/** How far an order has been paid. */
export interface OrderPaymentBreakdown {
  method: PaymentMethod | "wallet";
  amount: number;
  reference: string | null;
}

export interface OrderPaymentState {
  orderId: string;
  /** The order's price; null while it isn't known yet. */
  amount: number | null;
  paid: number;
  /** amount − paid, never below 0; null when the amount isn't known. */
  due: number | null;
  /** Whether the order is in a state where it can be paid (confirmed, not cancelled, priced). */
  payable: boolean;
  /** The viewer's wallet balance — only filled in for the client who owns the order. */
  walletBalance: number | null;
  /** Payment source breakdown for the order, ordered newest first when available. */
  paymentBreakdown: OrderPaymentBreakdown[];
}

/** One line of an order's payment history (e.g. on its invoice). */
export interface OrderPaymentRecord {
  id: string;
  kind: "payment" | "refund";
  /** Always positive; `kind` says which way it went. */
  amount: number;
  /** How it was paid: the payment's method, or "wallet" when it came from the client's existing balance. */
  method: PaymentMethod | "wallet";
  reference: string | null;
  note: string | null;
  actorName: string;
  createdAt: string;
  /** Gross external receipt when the payment was recorded directly against the order. */
  amountReceived?: number;
  /** Overpayment retained in the wallet, when staff chose wallet credit. */
  amountToWallet?: number;
  /** Overpayment returned outside the system at the time it was received. */
  amountRefunded?: number;
}

export type OrderPaymentExcessDisposition = "wallet" | "physical_refund";

/** One mobile money prompt (HivePay), as the client's payment screen follows it. */
export interface MobileMoneyCollection {
  id: string;
  /** What the phone is prompted for, and what's credited / applied. */
  amount: number;
  status: "pending" | "succeeded" | "failed";
  /** HivePay called it failed but it's still being asked about (a day): shown as "still confirming", not failed. */
  confirming: boolean;
  failureReason: string | null;
  orderId: string | null;
  network: string | null;
}

// --- The Business card (a business's own: what its customers pay it) ---------

export type BusinessEntryKind =
  | "customer_payment"
  | "fee"
  | "transfer_in"
  | "transfer_out"
  | "withdrawal"
  | "withdrawal_returned"
  // A studio paying a vendor's job in to Aming, and it coming back if refunded (packages/lib/vendors → jobs).
  | "vendor_payment"
  | "vendor_refund";

/** One line of a Business card's history. */
export interface BusinessCardEntry {
  id: string;
  kind: BusinessEntryKind;
  /** Signed: positive added to the balance, negative took from it. */
  amount: number;
  balanceAfter: number;
  note: string | null;
  /** Who did it: for a customer's payment, the customer. */
  actorName: string;
  createdAt: string;
}

/**
 * Money the owner asked for on their phone: waiting for staff, being sent by
 * the payment gateway, sent, or refused or failed (and put back on the card).
 */
export interface Withdrawal {
  id: string;
  amount: number;
  phone: string;
  status: "pending" | "sending" | "paid" | "rejected";
  /** Paid: the gateway's reference for the payout. */
  reference: string | null;
  /** Paid: what the gateway took from the amount (the phone received amount − fee). */
  payoutFee: number | null;
  /** Sent with the charge on top (since 2026-11-14): the phone received the whole amount, and the charge was Aming's. */
  feeOnAming: boolean;
  /** Pending: why the gateway didn't take it the last time staff approved it. */
  lastError: string | null;
  /** Rejected: why. */
  reason: string | null;
  createdAt: string;
}

/** A waiting withdrawal in the staff queue. */
export interface PendingWithdrawal extends Withdrawal {
  /** Whose money: a business's Business card, or a vendor's wallet (packages/lib/vendors). */
  from: "business" | "vendor";
  businessName: string;
  requestedByName: string;
}

/** One line of a vendor's wallet: a job's payment, Aming's fee on it, a withdrawal or one coming back. */
export interface VendorWalletEntry {
  id: string;
  kind: "job_payment" | "fee" | "withdrawal" | "withdrawal_returned";
  /** Signed: positive added to the balance, negative took from it. */
  amount: number;
  balanceAfter: number;
  note: string | null;
  createdAt: string;
}

/** A vendor's wallet as they see it. */
export interface VendorWalletView {
  balance: number;
  entries: VendorWalletEntry[];
  /** The latest withdrawals, the newest first. */
  withdrawals: Withdrawal[];
}

/** Money in and out of a Business card in one month ("2026-10"). */
export interface BusinessCardMonth {
  month: string;
  income: number;
  outcome: number;
}

/** A Business card as its business sees it. */
export interface BusinessCardView {
  /** Null until its first row: terms agreed, or a first payment. */
  card: WalletCard | null;
  /** Whether the business's owner has agreed to the wallet's current terms (./terms.ts): until then the card is off. */
  termsAccepted: boolean;
  balance: number;
  /** Newest first. */
  entries: BusinessCardEntry[];
  /** Newest first: the waiting ones, and the last few answered. */
  withdrawals: Withdrawal[];
  /** The last seven months, oldest first. */
  months: BusinessCardMonth[];
}

/** What every wallet server action returns. `error` is always safe to show. */
export type WalletResult<T = undefined> = T extends undefined
  ? { ok: true } | { ok: false; error: string }
  : { ok: true; data: T } | { ok: false; error: string };

/** What the money watch found that doesn't add up (packages/lib/wallet/server/watch.ts). */
export type MoneyAlertKind = "paid_not_credited" | "credited_not_paid" | "possible_double" | "payout_unconfirmed" | "recorded_by_hand" | "money_not_in_books" | "unusual_send";

/** Where money staff record by hand came from, and where it went. */
export interface MoneySource {
  senderName: string;
  senderPhone?: string | null;
  /** The day it really arrived, YYYY-MM-DD. */
  receivedOn: string;
  accountId: string;
}

export type MoneyAccountKind = "cash" | "bank" | "mobile_money" | "hivepay";

export interface MoneyAccount {
  id: string;
  name: string;
  kind: MoneyAccountKind;
}

export interface MoneyAlert {
  id: string;
  kind: MoneyAlertKind;
  amount: number;
  phone: string | null;
  /** What happened, in a sentence, with HivePay's reference. */
  detail: string;
  createdAt: string;
  /** A payout not confirmed: the payout (a withdrawal or bill payment), for "Not sent, return it". */
  payoutId: string | null;
}

/** Extra on the Aming card for top-ups while it runs (Marketing → Top-up bonus; migration 20261129120000). */
export interface TopupBonus {
  id: string;
  /** Percent of the top-up added, 1–100. */
  percent: number;
  /** Top-ups below this get nothing. */
  minAmount: number;
  startsAt: string;
  /** Null = runs until ended. */
  endsAt: string | null;
  status: "scheduled" | "running" | "ended";
  createdByName: string;
}

/** What someone fills in to start a top-up bonus. */
export interface TopupBonusInput {
  percent: number;
  minAmount: number;
  /** ISO instant; null = now. */
  startsAt: string | null;
  endsAt: string | null;
}
