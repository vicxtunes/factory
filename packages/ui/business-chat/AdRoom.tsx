"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@repo/ui/Button";
import { PhoneInput } from "@repo/ui/PhoneInput";
import { CheckCircle, Sparkle } from "@repo/ui/social/editor/icons";
import { startLeadAt } from "@repo/lib/business-messages/actions";
import type { PinnedAd } from "@repo/lib/ads/server";

/**
 * Where an ad leads (owner, 2026-11-29): a chat room, not a page to look around. The ad is pinned
 * at the top with its price; Alexis greets them; one tap on a question, or a few words, and their
 * name and number, and they're in the business's chat with Alexis selling.
 */
export function AdRoom({ slug, studioName, logoUrl, ad, signedIn, askContact, share }: { slug: string; studioName: string; logoUrl: string | null; ad: PinnedAd; signedIn: boolean; askContact: boolean; share?: boolean }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const thing = ad.service?.name ?? ad.title;
  const questions = [`How much is ${thing}?`, "Is my date free?", "Can I see more photos?", "I want to book"];

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    if (!text.trim()) return setError("Write your question, or tap one above.");
    setBusy(true);
    setError(null);
    const via = share ? "share" : "ad";
    const res = await startLeadAt(slug, signedIn || !askContact ? { message: text, via, ad: ad.id } : { name, phone, message: text, via, ad: ad.id });
    if (!res.ok) {
      setError(res.error);
      setBusy(false);
      return;
    }
    router.push(`/${res.data!.slug}/messages?c=${res.data!.chatId}`);
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 pb-8">
      {/* The ad, pinned */}
      <article className="overflow-hidden rounded-2xl border border-border bg-surface shadow-theme-sm">
        {ad.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed link to the business's photo
          <img src={ad.photoUrl} alt="" className="aspect-[4/3] w-full object-cover" />
        ) : null}
        <div className="space-y-1.5 p-4">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-lg font-bold leading-snug">{ad.title}</h1>
            {ad.service?.from ? (
              <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 tnum dark:bg-brand-500/15 dark:text-brand-300">From {ad.service.from}</span>
            ) : null}
          </div>
          <p className="text-sm text-muted">{ad.body}</p>
          {ad.service ? (
            <Link href={`/${slug}/s/${ad.service.slug}`} className="inline-block pt-1 text-sm font-medium text-brand-600 hover:underline">
              See all {ad.service.name} packages
            </Link>
          ) : null}
        </div>

        {/* The service's packages, to browse before asking (owner: better package navigation). Tapping one asks Alexis about it. */}
        {ad.service && ad.service.packages.length ? (
          <div className="border-t border-border px-4 py-3">
            <p className="mb-2 text-xs font-semibold text-muted">Packages</p>
            <div className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1" style={{ scrollbarWidth: "none" }}>
              {ad.service.packages.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setText(`Tell me about the ${p.name} package`)}
                  className="flex w-44 shrink-0 snap-start flex-col rounded-xl border border-border bg-background p-3 text-left transition hover:border-brand-400"
                >
                  <span className="truncate text-sm font-semibold">{p.name}</span>
                  <span className="mt-0.5 text-sm font-bold text-brand-600 tnum dark:text-brand-300">{p.price}</span>
                  {p.inclusions.length ? (
                    <ul className="mt-2 space-y-1">
                      {p.inclusions.map((inc) => (
                        <li key={inc} className="flex items-start gap-1.5 text-xs text-muted">
                          <CheckCircle className="mt-0.5 size-3 shrink-0 text-brand-500" />
                          <span className="line-clamp-1">{inc}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </article>

      {/* Alexis */}
      <div className="flex items-start gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-500 text-white">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- the business's logo
            <img src={logoUrl} alt="" className="size-full object-cover" />
          ) : (
            <Sparkle className="size-4" />
          )}
        </span>
        <div className="min-w-0">
          <p className="mb-1 text-xs text-muted">Alexis · {studioName}</p>
          <p className="rounded-2xl rounded-tl-sm bg-surface px-3.5 py-2.5 text-sm shadow-theme-xs">
            Hi! I&apos;m Alexis from {studioName}. Thanks for your interest in {thing}
            {ad.service?.from ? `, from ${ad.service.from}` : ""}. Ask me anything: prices, free dates, samples. I&apos;ll get you booked.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pl-11">
        {questions.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => setText(q)}
            className={`min-h-9 rounded-full border px-3 text-sm ${text === q ? "border-brand-500 bg-brand-25 font-medium text-brand-700 dark:bg-brand-500/10 dark:text-brand-300" : "border-border bg-surface hover:bg-gray-50 dark:hover:bg-white/5"}`}
          >
            {q}
          </button>
        ))}
      </div>

      <form onSubmit={send} className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-theme-sm">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Write your question…"
          className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-brand-500"
        />
        {/* Name and phone only when Alexis isn't answering: she asks for them in the chat (owner, 2026-12-01). */}
        {signedIn || !askContact ? null : (
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              autoComplete="name"
              placeholder="Your name"
              className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-brand-500"
            />
            <PhoneInput value={phone} onChange={setPhone} placeholder="Phone number" autoComplete="tel" className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-brand-500" />
          </div>
        )}
        {error ? <p className="text-sm text-error-600">{error}</p> : null}
        <Button type="submit" className="min-h-11 w-full font-semibold" loading={busy}>
          Send to {studioName}
        </Button>
        {signedIn ? null : <p className="text-center text-xs text-muted">{askContact ? `Your number is only for ${studioName} to reach you.` : "Alexis answers in seconds."}</p>}
      </form>
    </div>
  );
}

/** The ad a lead came from, pinned above their chat with the business. */
export function PinnedAdBar({ slug, ad }: { slug: string; ad: PinnedAd }) {
  const inner = (
    <>
      {ad.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed link to the business's photo
        <img src={ad.photoUrl} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{ad.title}</span>
        <span className="block truncate text-xs text-muted">{ad.service ? `${ad.service.name}${ad.service.from ? ` · from ${ad.service.from}` : ""}` : ad.body}</span>
      </span>
    </>
  );
  return ad.service ? (
    <Link href={`/${slug}/s/${ad.service.slug}`} className="mb-3 flex items-center gap-3 rounded-xl border border-border bg-surface p-2 pr-3 shadow-theme-xs hover:bg-gray-50 dark:hover:bg-white/5">
      {inner}
    </Link>
  ) : (
    <div className="mb-3 flex items-center gap-3 rounded-xl border border-border bg-surface p-2 pr-3 shadow-theme-xs">{inner}</div>
  );
}
