"use client";

import { useState, type ReactNode } from "react";

import { FormSheet } from "@repo/ui/FormSheet";
import { HistoryIcon } from "@repo/ui/icons";
import { PaymentMethods } from "@repo/ui/payments/PaymentMethods";
import { ENTRY_LABELS, METHOD_LABELS } from "@repo/lib/wallet/policy";
import type { TopupBonus, WalletEntry, WalletView } from "@repo/lib/wallet/types";

import { SendUp } from "@repo/ui/social/editor/icons";

import { BankCard } from "./BankCard";
import { SendMoney } from "./SendMoney";
import { Action, Pill, TILE, TileHead, Transactions, type TransactionRow } from "./MoneyCards";
import { Panel, PaymentLine, useMoney } from "./shared";

// The client's own wallet, laid out like the business's (design/ in the repo
// root): their Aming card's balance beside how to pay with it, then its
// transactions, with what they owe (`owing`, when there's anything) and the
// deposits not in the balance yet beside them from `lg` up, above them on a
// phone. "Add funds" (MTN / Airtel right here, a prompt on their phone, or
// the bank details: staff add a bank transfer once they see it on the
// statement) opens over the page: a sheet on a phone, a side panel on a desktop.

function amingRow(entry: WalletEntry): TransactionRow {
  const detail = [entry.orderNo ? `Order ${entry.orderNo}` : null, entry.method ? METHOD_LABELS[entry.method] : null, entry.note].filter(Boolean);
  return { id: entry.id, title: ENTRY_LABELS[entry.kind], detail: detail.join(" · ") || null, amount: entry.amount, createdAt: entry.createdAt, receiptUrl: entry.receiptUrl };
}

export function ClientWallet({
  wallet,
  owing,
  startAdding = false,
  bonus = null,
}: {
  wallet: WalletView;
  /** The running top-up bonus, told where clients add funds. */
  bonus?: TopupBonus | null;
  /** "You owe" and the unpaid invoices (packages/ui/invoices/ClientUnpaidInvoices). */
  owing?: ReactNode;
  /** Open "Add funds" straight away (the home screen's Add funds button links here with ?add=1). */
  startAdding?: boolean;
}) {
  const money = useMoney();
  const [adding, setAdding] = useState(startAdding);
  const [sending, setSending] = useState(false);
  const waiting = wallet.pending.reduce((sum, p) => sum + p.amount, 0);
  const aside = owing || wallet.pending.length > 0 || wallet.closed.length > 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-3">
          <BankCard
            label="Aming card"
            holder={wallet.clientName}
            balance={money(wallet.balance)}
            card={wallet.card ?? null}
            tone="brand"
            onAdd={() => setAdding(true)}
            addLabel="Add funds"
          />
          {waiting > 0 ? <p className="text-xs text-muted">{money(waiting)} waiting for confirmation</p> : null}
          {bonus ? <BonusNote bonus={bonus} money={money} /> : null}
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Action variant="solid" onClick={() => setAdding(true)}>
              Add funds
            </Action>
            <Action variant="outline" onClick={() => setSending(true)}>
              <SendUp className="size-4" /> Send
            </Action>
          </div>
        </div>

        <section aria-label="Paying with your wallet" className="relative flex flex-col overflow-hidden rounded-3xl bg-brand-500 p-5 text-white shadow-theme-xs sm:p-6 lg:col-span-2">
          <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
          <Pill className="relative self-start border-white/40">Pay from wallet</Pill>
          <p className="relative mt-8 text-2xl font-bold tracking-tight">Pay any order from your card</p>
          <p className="relative mt-2 text-sm text-white/80">
            Open the order and tap <span className="font-semibold text-white">Pay from wallet</span>. It comes off your balance straight away.
          </p>
          <div className="relative mt-6 grid grid-cols-2 gap-2 lg:mt-auto lg:pt-6">
            <div className="rounded-2xl bg-white/15 p-3">
              <p className="text-xs text-white/80">On your card</p>
              <p className="mt-1 truncate text-sm font-semibold tnum">{money(wallet.balance)}</p>
            </div>
            <div className="rounded-2xl bg-white/15 p-3">
              <p className="text-xs text-white/80">Waiting</p>
              <p className="mt-1 truncate text-sm font-semibold tnum">{money(waiting)}</p>
            </div>
          </div>
        </section>
      </div>

      <div className={`grid items-start gap-4 ${aside ? "lg:grid-cols-3" : ""}`}>
        {aside ? (
          <div className="min-w-0 space-y-4 lg:order-2">
            {owing}
            {wallet.pending.length ? (
              <Panel title="Waiting for confirmation">
                <p className="text-xs text-muted">We&apos;ll add these to your balance once we&apos;ve seen the money arrive.</p>
                <ul className="divide-y divide-border">
                  {wallet.pending.map((p) => (
                    <PaymentLine key={p.id} payment={p} />
                  ))}
                </ul>
              </Panel>
            ) : null}
            {wallet.closed.length ? (
              <Panel title="Not confirmed">
                <ul className="divide-y divide-border">
                  {wallet.closed.map((p) => (
                    <PaymentLine key={p.id} payment={p} />
                  ))}
                </ul>
              </Panel>
            ) : null}
          </div>
        ) : null}
        <section className={`${TILE} min-w-0 ${aside ? "lg:order-1 lg:col-span-2" : ""}`}>
          <TileHead icon={<HistoryIcon className="h-5 w-5" />} title="Transactions" />
          <div className="mt-3">
            <Transactions bare rows={wallet.entries.map(amingRow)} empty="No activity on your Aming card yet." />
          </div>
        </section>
      </div>

      <SendMoney open={sending} onClose={() => setSending(false)} myCard={wallet.card?.number ?? null} balance={wallet.balance} />

      {/* Over the page, not below it: a sheet on a phone, a side panel on a desktop. */}
      <FormSheet open={adding} onClose={() => setAdding(false)} title="Add funds to your Aming card">
        {bonus ? <BonusNote bonus={bonus} money={money} /> : null}
        <PaymentMethods pay="top-up" bankExtra={<p className="text-xs text-muted">We add bank transfers to your wallet once we see them on our statement.</p>} />
      </FormSheet>
    </div>
  );
}

/** "Top up 200,000 or more by 30 Nov and get 5% extra on your card." */
function BonusNote({ bonus, money }: { bonus: TopupBonus; money: (n: number) => string }) {
  const until = bonus.endsAt ? ` by ${new Date(bonus.endsAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "";
  return (
    <p className="rounded-2xl bg-success-50 px-4 py-3 text-sm font-medium text-success-700 dark:bg-success-500/15 dark:text-success-500">
      Top up {bonus.minAmount > 0 ? `${money(bonus.minAmount)} or more` : "any amount"}
      {until} and get <span className="font-bold">{bonus.percent}% extra</span> on your card.
    </p>
  );
}
