"use client";

// Swap check screen (section 5.6/7): prices, choose, results, rounds.
// While open: only "x of n answered". After close: counts only.
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { monthLabel } from "@/lib/months";

type PriceView = { placeId: string; label: string; priceSen: number };

type RoundView = {
  id: string;
  number: number;
  month: string;
  status: "open" | "closed";
  prices: PriceView[];
  answered: number;
  eligible: number;
  counts: Array<{ placeId: string; label: string; count: number }> | null;
  ownCount: number | null;
  everyoneAnsweredAndOwn: boolean | null;
  myChoice: string | null;
  myPlaceId: string | null;
};

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

function SwapBody() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const month = searchParams.get("month") ?? "";
  const [rounds, setRounds] = useState<RoundView[] | null>(null);
  const [isManager, setIsManager] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // "Open another round" is hidden while a round is open: the server
  // refuses a second open round for the same month.
  const hasOpenRound = rounds?.some((r) => r.status === "open") ?? false;

  const load = useCallback(async () => {
    if (!month) return;
    const res = await fetch(`/api/swap-rounds?month=${month}`);
    if (res.status === 401) {
      router.push("/");
      return;
    }
    const data = await res.json();
    setRounds(data.rounds ?? []);
    // manager check: attempt a harmless manager-only read
    const setupRes = await fetch("/api/house/setup");
    setIsManager(setupRes.ok);
  }, [month, router]);

  useEffect(() => {
    load();
  }, [load]);

  async function openRound() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/swap-rounds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not open the round");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function closeRound(id: string) {
    if (!confirm("Close this round? People cannot change their answers after.")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/swap-rounds/${id}/close`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not close the round");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function choose(roundId: string, placeId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/swap-rounds/${roundId}/choice`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placeId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not save your choice");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!month) {
    return (
      <main className="mx-auto w-full max-w-md px-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Swap check</h1>
        <p className="mt-4 text-secondary-text">Pick a month on your house page first.</p>
        <Link href="/house" className="mt-6 underline">Back to my house</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-16 pt-16">
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Swap check</h1>
        <span className="text-secondary-text">{monthLabel(month)}</span>
      </div>

      <div className="mt-4">
        <h2 className="text-lg font-semibold">Would you swap rooms?</h2>
        <p className="mt-2 text-secondary-text">
          Each room has a monthly price per person. Look at the prices and
          pick the room you would rather have. Happy where you are? Pick your
          own room.
        </p>
        <p className="mt-2 text-secondary-text">
          Your answer is private. When the round closes, everyone sees only
          how many people picked each room.
        </p>
        <p className="mt-2 text-secondary-text">
          If everyone keeps their own room, the prices are fair for this
          house. If not, the manager changes the prices and asks again.
        </p>
        <details className="mt-3">
          <summary className="text-sm font-medium text-secondary-text">
            Good to know
          </summary>
          <ul className="mt-2 space-y-1 text-sm text-secondary-text">
            <li>In a small house, people may guess who picked what.</li>
            <li>It helps the house talk; it is not proof.</li>
            <li>If someone has not answered, it does not show agreement.</li>
          </ul>
        </details>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-error/30 bg-error/5 p-3 text-sm text-error">
          {error}
        </p>
      )}

      {rounds === null ? (
        <p className="mt-8 text-secondary-text">Loading...</p>
      ) : rounds.length === 0 ? (
        <div className="rule-dotted mt-8 pt-6">
          <p className="text-secondary-text">No rounds yet.</p>
          {isManager && (
            <div className="mt-4">
              <Button size="lg" className="h-12 w-full text-base" disabled={busy} onClick={openRound}>
                Open round 1
              </Button>
              <p className="mt-2 text-sm text-secondary-text">
                Prices come from rent, electricity, water and wifi only.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-8 space-y-10">
          {rounds.map((round) => (
            <section key={round.id} className="rule-dotted pt-6 first:pt-0 first:border-t-0">
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-semibold">Round {round.number}</h2>
                <span className="text-sm text-secondary-text">
                  {round.status === "open" ? "Open" : "Closed"}
                </span>
              </div>

              {/* Prices */}
              <ul className="mt-4 space-y-1">
                {round.prices.map((p) => (
                  <li key={p.placeId} className="flex justify-between">
                    <span>{p.label}</span>
                    <span className="tnum">{rm(p.priceSen)}</span>
                  </li>
                ))}
              </ul>

              {/* Progress while open: only counts, never who */}
              {round.status === "open" && (
                <>
                  <p className="mt-4 text-sm text-secondary-text">
                    {round.answered} of {round.eligible} answered
                  </p>

                  {round.myPlaceId && (
                    <div className="mt-4">
                      <p className="text-sm font-medium">Your pick</p>
                      <ul className="mt-2 space-y-2">
                        {round.prices.map((p) => (
                          <li key={p.placeId}>
                            <Button
                              variant={round.myChoice === p.placeId ? "default" : "outline"}
                              size="lg"
                              disabled={busy}
                              onClick={() => choose(round.id, p.placeId)}
                              className="h-12 w-full justify-start px-4 text-base"
                            >
                              {p.label}
                              {p.placeId === round.myPlaceId && (
                                <span className="ml-auto text-sm opacity-80">your place now</span>
                              )}
                            </Button>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-sm text-secondary-text">
                        Picking your own place means you are happy with it. You
                        can change your pick until the round closes.
                      </p>
                      <p className="mt-1 text-sm text-secondary-text">
                        Pick the room you would rather live in at these prices.
                      </p>
                    </div>
                  )}

                  {isManager && (
                    <Button
                      variant="outline"
                      size="lg"
                      className="mt-4 h-12 w-full text-base"
                      disabled={busy}
                      onClick={() => closeRound(round.id)}
                    >
                      Close this round
                    </Button>
                  )}
                </>
              )}

              {/* After close: counts only */}
              {round.status === "closed" && round.counts && (
                <div className="mt-4">
                  <ul className="space-y-1">
                    {round.counts.map((c) => (
                      <li key={c.placeId} className="flex justify-between">
                        <span>
                          {c.label}
                          {c.placeId === round.myPlaceId && " (own)"}
                        </span>
                        <span className="tnum">{c.count}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-sm text-secondary-text">
                    {round.answered} of {round.eligible} answered
                  </p>
                  {round.everyoneAnsweredAndOwn ? (
                    <p className="mt-2 font-medium text-ledger">
                      No one prefers another place
                    </p>
                  ) : (
                    <p className="mt-2 text-secondary-text">
                      {round.answered < round.eligible
                        ? "Some people have not answered, so this does not show agreement."
                        : isManager
                          ? "Someone would rather have another room. Try changing that room's difference by RM5 in Settings, then open another round."
                          : "At least one person prefers another place."}
                    </p>
                  )}
                </div>
              )}
            </section>
          ))}

          {isManager && !hasOpenRound && (
            <Button size="lg" className="h-12 w-full text-base" disabled={busy} onClick={openRound}>
              Open another round
            </Button>
          )}
        </div>
      )}

      <div className="mt-8">
        <Link href={`/house?month=${month}`} className="underline">
          Back to my house
        </Link>
      </div>
    </main>
  );
}

export default function SwapPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-md px-6 pt-16">
          <h1 className="text-3xl font-semibold tracking-tight">Swap check</h1>
          <p className="mt-4 text-secondary-text">Loading...</p>
        </main>
      }
    >
      <SwapBody />
    </Suspense>
  );
}
