"use client";

// My Business → Social Media: one tap to hand running ads and answering leads
// to the Aming team (packages/lib/managed). The owner only; free.

import { useTransition } from "react";
import { useRouter } from "next/navigation";

import { setManagedService } from "@repo/lib/managed/actions";
import { Button } from "@repo/ui/Button";
import { toast } from "@repo/ui/Toaster";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Kampala" });

export function OptInCard({ since }: { since: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const managed = !!since;

  const set = (on: boolean) =>
    start(async () => {
      const r = await setManagedService(on);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(on ? "Aming is now running your ads and leads." : "You're running your ads and leads again.");
      router.refresh();
    });

  return (
    <div className="rounded-[var(--radius)] border border-border bg-white p-5 dark:bg-gray-900">
      {managed ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-foreground">Aming is running your ads &amp; leads</p>
            <p className="mt-1 text-sm text-muted">Since {day(since!)}. Our team starts and watches your ads and answers the people who write. When a lead books, they become your client.</p>
          </div>
          <Button variant="danger" size="sm" loading={pending} onClick={() => confirm("Stop Aming managing your ads and leads? You'll run them yourself again.") && set(false)}>
            Stop
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-foreground">Let Aming run your ads &amp; leads</p>
            <p className="mt-1 max-w-xl text-sm text-muted">
              Hand it to our team: we start and watch your Facebook &amp; Instagram ads (paid from your Aming card, as now) and answer the people who write. When a lead books, they become your client. It&apos;s free, and you can stop any time.
            </p>
          </div>
          <Button loading={pending} onClick={() => set(true)}>
            Manage my ads and leads
          </Button>
        </div>
      )}
    </div>
  );
}
