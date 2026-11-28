"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { AlertTriangle, CheckCircle, Close, InfoCircle, XCircle } from "@repo/ui/social/editor/icons";

// Toasts (owner, 2026-11-28: "no toaster for info, error, guidance"): short
// messages that slide in and leave by themselves, for what just happened
// (success), what went wrong and why (error), a pointer to the next step (info)
// and a heads-up (warning), each with an optional button. One <Toaster /> sits
// in each app's root layout; anything in the browser calls toast.success(…).
// Phone: at the top (the bottom has the menu); computer: bottom right.

export type ToastKind = "success" | "error" | "info" | "warning";

export interface ToastAction {
  label: string;
  /** A page to open, or something to do. */
  href?: string;
  onClick?: () => void;
}

export interface ToastOptions {
  /** A short second line. */
  description?: string;
  action?: ToastAction;
  /** How long it stays (ms); errors stay longer, 0 stays until closed. */
  duration?: number;
}

interface Toast extends ToastOptions {
  id: number;
  kind: ToastKind;
  title: string;
}

// ── The store: a list the Toaster listens to ──────────────────────────────

let toasts: Toast[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const MAX = 4;
const DEFAULT_MS: Record<ToastKind, number> = { success: 4000, info: 6000, warning: 7000, error: 8000 };

function show(kind: ToastKind, title: string, options: ToastOptions = {}): number {
  const id = next++;
  // The same message twice in a row (a double tap) shows once.
  toasts = toasts.filter((t) => !(t.kind === kind && t.title === title));
  toasts = [...toasts, { id, kind, title, ...options }].slice(-MAX);
  emit();
  return id;
}

export function dismissToast(id: number): void {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export const toast = {
  success: (title: string, options?: ToastOptions) => show("success", title, options),
  error: (title: string, options?: ToastOptions) => show("error", title, options),
  info: (title: string, options?: ToastOptions) => show("info", title, options),
  warning: (title: string, options?: ToastOptions) => show("warning", title, options),
  /** A server action's answer: its error as an error toast, else `success` (if given). Returns whether it worked. */
  result(res: { ok: boolean; error?: string }, success?: string, options?: ToastOptions): boolean {
    if (!res.ok) show("error", res.error ?? "It couldn't be done. Try again.");
    else if (success) show("success", success, options);
    return res.ok;
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => toasts;
const serverSnapshot: Toast[] = [];

// ── The view ──────────────────────────────────────────────────────────────

const LOOK: Record<ToastKind, { icon: (p: { className?: string }) => React.ReactNode; tint: string; bar: string }> = {
  success: { icon: CheckCircle, tint: "text-success-600 dark:text-success-500", bar: "bg-success-500" },
  error: { icon: XCircle, tint: "text-error-600 dark:text-error-500", bar: "bg-error-500" },
  info: { icon: InfoCircle, tint: "text-blue-600 dark:text-blue-400", bar: "bg-blue-500" },
  warning: { icon: AlertTriangle, tint: "text-warning-600 dark:text-warning-500", bar: "bg-warning-500" },
};

export function Toaster() {
  const list = useSyncExternalStore(subscribe, snapshot, () => serverSnapshot);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-[100] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:items-end"
    >
      {list.map((t) => (
        <ToastCard key={t.id} toast={t} />
      ))}
    </div>
  );
}

function ToastCard({ toast: t }: { toast: Toast }) {
  const [shown, setShown] = useState(false);
  const [paused, setPaused] = useState(false);
  const look = LOOK[t.kind];
  const Icon = look.icon;
  const duration = t.duration ?? DEFAULT_MS[t.kind];

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!duration || paused) return;
    const timer = window.setTimeout(() => dismissToast(t.id), duration);
    return () => window.clearTimeout(timer);
  }, [t.id, duration, paused]);

  const action = t.action ? (
    t.action.href ? (
      <Link href={t.action.href} onClick={() => dismissToast(t.id)} className="text-sm font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400">
        {t.action.label}
      </Link>
    ) : (
      <button
        type="button"
        onClick={() => {
          t.action?.onClick?.();
          dismissToast(t.id);
        }}
        className="text-sm font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400"
      >
        {t.action.label}
      </button>
    )
  ) : null;

  return (
    <div
      role={t.kind === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-2xl border border-border bg-surface py-3 pr-2 pl-4 shadow-theme-lg transition-all duration-200 ease-out ${shown ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0 sm:translate-x-4 sm:translate-y-0"}`}
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${look.bar}`} aria-hidden />
      <Icon className={`mt-0.5 size-5 shrink-0 ${look.tint}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{t.title}</p>
        {t.description ? <p className="mt-0.5 text-sm text-muted">{t.description}</p> : null}
        {action ? <div className="mt-1.5">{action}</div> : null}
      </div>
      <button type="button" aria-label="Close" onClick={() => dismissToast(t.id)} className="grid size-8 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/5">
        <Close className="size-4" />
      </button>
    </div>
  );
}
