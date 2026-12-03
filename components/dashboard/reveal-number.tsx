"use client";

import { useState } from "react";
import { toast } from "sonner";

import { payoutFullNumber } from "@/lib/payouts";

// Shows the masked number from the list. "Show" fetches the full one for this person only, and the API logs it.
export function RevealNumber({
  value,
  candidateId,
}: {
  value: string | null | undefined;
  candidateId: string;
}) {
  const [full, setFull] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!value) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  /** Fetched once per mount, then toggled locally. */
  const toggle = async () => {
    if (shown) {
      setShown(false);
      return;
    }
    if (full) {
      setShown(true);
      return;
    }
    setLoading(true);
    try {
      const answer = await payoutFullNumber(candidateId);
      setFull(answer.number);
      setShown(true);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not load the number.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`truncate font-mono text-xs ${shown ? "select-all" : ""}`}>
        {shown && full ? full : value}
      </span>
      <button
        type="button"
        aria-label={shown ? "Hide number" : "Show full number"}
        disabled={loading}
        // stopPropagation, or revealing a number also toggles the row it sits in.
        onClick={(event) => {
          event.stopPropagation();
          void toggle();
        }}
        className="text-xs font-semibold text-primary underline underline-offset-2 hover:text-foreground disabled:opacity-50"
      >
        {loading ? "Loading…" : shown ? "Hide" : "Show"}
      </button>
    </span>
  );
}
