"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@repo/ui/Button";
import { setStudioBeta } from "@repo/lib/beta/actions";

/** Aming adds a business to the beta (new features before public release), or takes it out. */
export function BetaToggle({ studioId, on }: { studioId: string; on: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-sm">{on ? "In the beta — gets new features early." : "Not in the beta."}</span>
      <Button
        variant={on ? "secondary" : "primary"}
        loading={pending}
        onClick={() => {
          setError(null);
          start(async () => {
            const res = await setStudioBeta(studioId, !on);
            if (!res.ok) return setError(res.error);
            router.refresh();
          });
        }}
      >
        {on ? "Remove from beta" : "Add to beta"}
      </Button>
      {error ? <p className="w-full text-sm text-error-600 dark:text-error-400">{error}</p> : null}
    </div>
  );
}
