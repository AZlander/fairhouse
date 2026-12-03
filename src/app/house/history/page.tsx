"use client";

// History page (5.8): each month with bills total, collected, paid count
// and its label. My history below.
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

type MonthItem = {
  month: string;
  label: string;
  billsTotalSen: number;
  collectedSen: number;
  paidCount: number;
  peopleCount: number;
  complete: boolean | null;
};

type MyHistoryItem = {
  month: string;
  label: string;
  dueSen: number | null;
  paidSen: number | null;
};

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

function HistoryBody() {
  const router = useRouter();
  const [months, setMonths] = useState<MonthItem[] | null>(null);
  const [myHistory, setMyHistory] = useState<MyHistoryItem[] | null>(null);
  const [isManager, setIsManager] = useState(false);
  const [addMonth, setAddMonth] = useState("");
  const [addTotal, setAddTotal] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/history");
    if (res.status === 401) {
      router.push("/");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setMonths(data.months ?? []);
    }
    const me = await fetch("/api/history/me");
    if (me.ok) {
      const data = await me.json();
      setMyHistory(data.history ?? []);
    }
    const setup = await fetch("/api/house/setup");
    setIsManager(setup.ok);
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  async function addRecordedMonth(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}-\d{2}$/.test(addMonth)) {
      setAddError("Pick a month");
      return;
    }
    const sen = Math.round(parseFloat(addTotal || "0") * 100);
    if (!Number.isFinite(sen) || sen < 0) {
      setAddError("Enter the bills total in ringgit");
      return;
    }
    setBusy(true);
    setAddError(null);
    try {
      const res = await fetch("/api/months", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: addMonth, billsTotalSen: sen, payments: {} }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddError(data.message ?? "Could not add the month");
        return;
      }
      setAddMonth("");
      setAddTotal("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-16 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">History</h1>

      <section className="rule-dotted mt-8 pt-6">
        <h2 className="text-lg font-semibold">Months</h2>
        {months === null ? (
          <p className="mt-2 text-secondary-text">Loading...</p>
        ) : months.length === 0 ? (
          <p className="mt-2 text-secondary-text">No months yet.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {months.map((m) => (
              <li key={m.month}>
                <Link href={`/house/history/${m.month}`} className="block">
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium">{m.month}</span>
                    <span className="text-sm text-secondary-text">{m.label}</span>
                  </div>
                  <div className="mt-1 flex justify-between text-sm">
                    <span className="text-secondary-text">Bills</span>
                    <span className="tnum">{rm(m.billsTotalSen)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-secondary-text">Collected</span>
                    <span className="tnum">{rm(m.collectedSen)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-secondary-text">Paid</span>
                    <span className="tnum">
                      {m.paidCount} of {m.peopleCount}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {myHistory && myHistory.length > 0 && (
        <section className="rule-dotted mt-8 pt-6">
          <h2 className="text-lg font-semibold">My history</h2>
          <ul className="mt-4 space-y-3">
            {myHistory.map((h) => (
              <li key={h.month}>
                <div className="flex items-baseline justify-between">
                  <span className="font-medium">{h.month}</span>
                  <span className="text-sm text-secondary-text">{h.label}</span>
                </div>
                <div className="mt-1 flex justify-between text-sm">
                  {h.dueSen !== null ? (
                    <>
                      <span className="text-secondary-text">Due</span>
                      <span className="tnum">{rm(h.dueSen)}</span>
                    </>
                  ) : (
                    <span className="text-secondary-text">Recorded month</span>
                  )}
                  {h.dueSen !== null && (
                    <span className="tnum ml-4">
                      paid <span className="tnum">{rm(h.paidSen ?? 0)}</span>
                    </span>
                  )}
                </div>
                {h.dueSen === null && (
                  <div className="flex justify-between text-sm">
                    <span className="text-secondary-text">Paid</span>
                    <span className="tnum">{rm(h.paidSen ?? 0)}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isManager && (
        <section className="rule-dotted mt-8 pt-6">
          <h2 className="text-lg font-semibold">Add a past month</h2>
          <p className="mt-1 text-sm text-secondary-text">
            From old records: type in the bills total and what people
            actually paid. Amounts only, never estimates.
          </p>
          <form onSubmit={addRecordedMonth} className="mt-4 grid gap-2">
            <input
              type="month"
              aria-label="Month"
              value={addMonth}
              onChange={(e) => setAddMonth(e.target.value)}
              className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
            />
            <input
              inputMode="decimal"
              aria-label="Bills total in ringgit"
              value={addTotal}
              onChange={(e) => setAddTotal(e.target.value)}
              placeholder="Bills total, e.g. 1500"
              className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
            />
            {addError && <p className="text-sm text-error">{addError}</p>}
            <button
              type="submit"
              disabled={busy}
              className="h-12 rounded-md border border-hairline px-4 text-base font-medium active:bg-muted"
            >
              {busy ? "Adding..." : "Add month"}
            </button>
          </form>
        </section>
      )}

      <div className="mt-8">
        <Link href="/house" className="underline">
          Back to my house
        </Link>
      </div>
    </main>
  );
}

export default function HistoryPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-md px-6 pt-16">
          <h1 className="text-3xl font-semibold tracking-tight">History</h1>
          <p className="mt-4 text-secondary-text">Loading...</p>
        </main>
      }
    >
      <HistoryBody />
    </Suspense>
  );
}
