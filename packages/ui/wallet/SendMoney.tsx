"use client";

import { useState } from "react";

import { Button } from "@repo/ui/Button";
import { Field, TextInput } from "@repo/ui/Field";
import { FormSheet } from "@repo/ui/FormSheet";
import { CheckCircle, Copy } from "@repo/ui/social/editor/icons";
import { toast } from "@repo/ui/Toaster";
import { findAmingCard, sendToAmingCard } from "@repo/lib/wallet/actions";

import { useMoney } from "./shared";
import { PinSheet } from "./WalletPin";

/**
 * Send money to another Aming card by its number (owner, 2026-12-01): the number, then whose card it
 * is (masked) before anything moves, the amount and a note, the wallet PIN every time, then done.
 * Their own number is at the top with Copy, to share for receiving.
 */
const grouped = (digits: string) => digits.replace(/(\d{4})(?=\d)/g, "$1 ");

export function SendMoney({ open, onClose, myCard, balance }: { open: boolean; onClose: () => void; myCard: string | null; balance: number }) {
  const money = useMoney();
  const [card, setCard] = useState("");
  const [to, setTo] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ toName: string; amount: number; balance: number } | null>(null);
  const [settingPin, setSettingPin] = useState(false);
  const digits = card.replace(/\D/g, "").slice(0, 16);
  const value = Math.round(Number(amount.replace(/\D/g, "")) || 0);

  function close() {
    setCard("");
    setTo(null);
    setAmount("");
    setNote("");
    setPin("");
    setError(null);
    setDone(null);
    onClose();
  }

  async function find() {
    setBusy(true);
    setError(null);
    const res = await findAmingCard(digits);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setTo(res.data!.name);
  }

  async function send() {
    setBusy(true);
    setError(null);
    const res = await sendToAmingCard({ card: digits, amount: value, note, pin });
    setBusy(false);
    setPin("");
    if (!res.ok) {
      // No PIN yet: set one here, then they type it and send.
      if (res.error === "Set a wallet PIN first.") setSettingPin(true);
      return setError(res.error);
    }
    setDone({ toName: res.data!.toName, amount: value, balance: res.data!.balance });
  }

  return (
    <>
    <PinSheet
      open={settingPin}
      onClose={() => setSettingPin(false)}
      onUnlocked={() => {
        setSettingPin(false);
        setError("PIN set. Type it above and send.");
      }}
    />
    <FormSheet open={open} onClose={close} title="Send money">
      {done ? (
        <div className="flex flex-col items-center py-6 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-success-50 text-success-600 dark:bg-success-500/15">
            <CheckCircle className="size-7" />
          </span>
          <p className="mt-4 text-2xl font-bold tnum">{money(done.amount)}</p>
          <p className="mt-1 text-sm text-muted">sent to {done.toName}</p>
          <p className="mt-4 text-xs text-muted">{money(done.balance)} left on your card</p>
          <Button className="mt-6 w-full" onClick={close}>
            Done
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {myCard ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-background px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs text-muted">Your card number, to receive</p>
                <p className="truncate font-mono text-sm tnum">{grouped(myCard)}</p>
              </div>
              <button
                type="button"
                aria-label="Copy your card number"
                className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface"
                onClick={() => void navigator.clipboard?.writeText(myCard).then(() => toast.success("Card number copied"), () => {})}
              >
                <Copy className="size-4" />
              </button>
            </div>
          ) : null}

          <Field label="Their Aming card number">
            <TextInput
              value={grouped(digits)}
              onChange={(e) => {
                setCard(e.target.value);
                setTo(null);
                setError(null);
              }}
              inputMode="numeric"
              autoComplete="off"
              placeholder="9256 0000 0000 0000"
              className="font-mono text-base tnum"
            />
          </Field>

          {to ? (
            <div className="flex items-center gap-3 rounded-2xl border border-border px-4 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-500 text-sm font-semibold text-white">{to.slice(0, 1)}</span>
              <div className="min-w-0">
                <p className="truncate font-semibold">{to}</p>
                <p className="text-xs text-muted">Aming card •••• {digits.slice(-4)}</p>
              </div>
            </div>
          ) : null}

          {to ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Amount (UGX)" hint={`${money(balance)} on your card`}>
                  <TextInput value={amount ? Number(amount.replace(/\D/g, "")).toLocaleString("en-UG") : ""} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 9))} inputMode="numeric" placeholder="50,000" className="text-base tnum" />
                </Field>
                <Field label="Note (optional)">
                  <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder="Transport for Saturday" className="text-base" />
                </Field>
              </div>
              <Field label="Wallet PIN">
                <TextInput value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} type="password" inputMode="numeric" autoComplete="off" placeholder="••••" className="w-32 text-center text-lg tracking-[0.5em]" />
              </Field>
            </>
          ) : null}

          {error ? <p className="text-sm text-error-600 dark:text-error-400">{error}</p> : null}

          {to ? (
            <Button className="min-h-12 w-full font-semibold" loading={busy} disabled={busy || value < 500 || pin.length !== 4} onClick={send}>
              {value >= 500 ? `Send ${money(value)} to ${to}` : "Send"}
            </Button>
          ) : (
            <Button className="min-h-12 w-full font-semibold" loading={busy} disabled={busy || digits.length !== 16} onClick={find}>
              Find card
            </Button>
          )}
          <p className="text-center text-xs text-muted">It stays Aming money on their card, for paying on Aming. Sends can&apos;t be undone.</p>
        </div>
      )}
    </FormSheet>
    </>
  );
}
