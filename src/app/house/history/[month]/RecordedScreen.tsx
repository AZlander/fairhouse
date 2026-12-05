"use client";

// Recorded month view (5.8): bill totals and what people actually paid.
// No shares, no "Why do I pay this?". Until complete: "Incomplete record"
// and no over or short figure. Never estimates.
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { RecordedMonthView } from "@/server/history";
import { monthLabel } from "@/lib/months";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

export default function RecordedScreen({
  view,
  isManager,
}: {
  view: RecordedMonthView;
  isManager: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function markComplete(complete: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/months/${view.month}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complete }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? "Could not save");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-16 pt-16">
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">{monthLabel(view.month)}</h1>
        <span className="text-sm text-secondary-text">
          {view.complete ? "Recorded before FairHouse" : "Incomplete record"}
        </span>
      </div>

      <section className="rule-dotted mt-8 pt-6">
        <div className="flex justify-between">
          <span>Bills total</span>
          <span className="tnum">{rm(view.billsTotalSen)}</span>
        </div>

        <h2 className="mt-6 text-lg font-semibold">What people paid</h2>
        {view.payments.length === 0 ? (
          <p className="mt-2 text-sm text-secondary-text">
            {view.complete ? "Nobody recorded as paid." : "Hidden until complete."}
          </p>
        ) : (
          <ul className="mt-3 space-y-1">
            {view.payments.map((p) => (
              <li key={p.personId} className="flex justify-between">
                <span>{p.nickname}</span>
                <span className="tnum">{rm(p.amountSen)}</span>
              </li>
            ))}
          </ul>
        )}

        {/* Over or short: only when complete */}
        {view.complete ? (
          <div className="rule-dotted mt-4 flex justify-between pt-2 font-semibold">
            <span>{(view.overShortSen ?? 0) >= 0 ? "Over" : "Short"}</span>
            <span className="tnum">{rm(Math.abs(view.overShortSen ?? 0))}</span>
          </div>
        ) : (
          <p className="mt-4 text-sm text-secondary-text">
            The over or short figure appears once the record is complete.
            Type in what you know; never estimate.
          </p>
        )}

        {view.note && (
          <p className="mt-4 text-sm text-secondary-text">Note: {view.note}</p>
        )}
      </section>

      {isManager && (
        <div className="mt-8">
          <Button
            variant="outline"
            size="lg"
            className="h-12 w-full text-base"
            disabled={busy}
            onClick={() => markComplete(!view.complete)}
          >
            {view.complete ? "Mark incomplete" : "Mark complete"}
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-error">{error}</p>
      )}

      <div className="mt-6">
        <a href="/house/history" className="underline">
          Back to history
        </a>
      </div>
    </main>
  );
}
