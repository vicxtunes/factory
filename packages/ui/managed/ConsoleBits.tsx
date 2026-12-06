"use client";

// Factory → Managed ads & leads: the team's controls on a managed business
// (packages/lib/managed). They answer a lead's chat as the business, hand it to
// or from Alexis, and pause, resume or stop its ads.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { isLive, type AdStatus } from "@repo/lib/ads/core";
import { pauseBusinessAd, replyAsBusiness, setChatAssistant, stopBusinessAd } from "@repo/lib/managed/actions";
import { Button } from "@repo/ui/Button";
import { TextArea } from "@repo/ui/Field";
import { Copy } from "@repo/ui/social/editor/icons";
import { toast } from "@repo/ui/Toaster";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (work: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: () => void) =>
    start(async () => {
      const r = await work();
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      done?.();
      router.refresh();
    });
  return { pending, run };
}

export function ReplyBox({ tenantId, chatId }: { tenantId: string; chatId: string }) {
  const [body, setBody] = useState("");
  const { pending, run } = useAction();
  return (
    <div className="flex items-end gap-2">
      <TextArea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Reply as the business…" className="flex-1" />
      <Button loading={pending} disabled={!body.trim()} onClick={() => run(() => replyAsBusiness(tenantId, chatId, body), () => setBody(""))}>
        Send
      </Button>
    </div>
  );
}

export function AssistantToggle({ tenantId, chatId, paused }: { tenantId: string; chatId: string; paused: boolean }) {
  const { pending, run } = useAction();
  return (
    <Button variant="secondary" size="sm" loading={pending} onClick={() => run(() => setChatAssistant(tenantId, chatId, !paused))}>
      {paused ? "Let Alexis answer" : "Take over from Alexis"}
    </Button>
  );
}

export function AdControls({ tenantId, adId, status, kind, link }: { tenantId: string; adId: string; status: AdStatus; kind?: "meta" | "link"; link?: string }) {
  const { pending, run } = useAction();
  if (!isLive(status)) return null;
  if (kind === "link") {
    const copy = async () => {
      if (!link) return;
      try {
        await navigator.clipboard.writeText(link);
        toast.success("Link copied", { description: "Paste it in the business's TikTok, bio or status." });
      } catch {
        toast.error("Couldn't copy", { description: link });
      }
    };
    return (
      <span className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={copy}>
          <Copy className="size-3.5" /> Copy link
        </Button>
        <Button variant="danger" size="sm" loading={pending} onClick={() => confirm("Stop this link? It will leave the live list.") && run(() => stopBusinessAd(tenantId, adId))}>
          Stop
        </Button>
      </span>
    );
  }
  return (
    <span className="flex gap-2">
      {status === "paused" ? (
        <Button variant="secondary" size="sm" loading={pending} onClick={() => run(() => pauseBusinessAd(tenantId, adId, false))}>
          Resume
        </Button>
      ) : (
        <Button variant="secondary" size="sm" loading={pending} onClick={() => run(() => pauseBusinessAd(tenantId, adId, true))}>
          Pause
        </Button>
      )}
      <Button variant="danger" size="sm" loading={pending} onClick={() => confirm("Stop this ad? The unspent money goes back to the business's Aming card.") && run(() => stopBusinessAd(tenantId, adId))}>
        Stop
      </Button>
    </span>
  );
}
