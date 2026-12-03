"use client";

// Report screen (section 7): everyone's totals, breakdown, house totals.
// The manager sees an unpaid list. Individual amounts appear only when
// the server says they are visible (5.8).
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

type ShareDetail = {
  billLabel: string;
  billType: string;
  amountSen: number;
  why: string[];
};

type PersonView = {
  personId: string;
  nickname: string;
  dueSen: number;
  paidSen: number;
  balanceSen: number;
  feeLines: Array<{ label: string; amountSen: number }>;
  shares: ShareDetail[];
  visible: boolean;
};

type ReportView = {
  month: string;
  status: "open" | "closed";
  closedAt: string | null;
  reopenedAt: string | null;
  people: PersonView[];
  house: {
    billsTotalSen: number;
    sharesTotalSen: number;
    feesTotalSen: number;
    surplusSen: number;
    collectedSen: number;
  };
  manager: boolean;
  unpaid: string[];
  payments?: Array<{ id: string; personId: string; nickname: string; amountSen: number }>;
};

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

function ReportBody() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const month = searchParams.get("month") ?? "";
  const [view, setView] = useState<ReportView | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!month) return;
    const res = await fetch(`/api/report?month=${month}`);
    if (res.status === 401) {
      router.push("/");
      return;
    }
    setView(await res.json());
  }, [month, router]);

  useEffect(() => {
    load();
  }, [load]);

  if (!month) {
    return (
      <main className="mx-auto w-full max-w-md px-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Report</h1>
        <p className="mt-4 text-secondary-text">Pick a month on your house page first.</p>
        <Link href="/house" className="mt-6 underline">Back to my house</Link>
      </main>
    );
  }

  if (!view) {
    return (
      <main className="mx-auto w-full max-w-md px-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Report</h1>
        <p className="mt-4 text-secondary-text">Loading...</p>
      </main>
    );
  }

  const charged = view.house.sharesTotalSen + view.house.feesTotalSen;
  const difference = charged - view.house.billsTotalSen - view.house.surplusSen;

  async function markPaid(personId: string, amountSen: number) {
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month, personId, amountSen }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.message ?? "Could not mark as paid");
      return;
    }
    load();
  }

  async function undoPayment(paymentId: string) {
    if (!confirm("Undo this payment record?")) return;
    const res = await fetch(`/api/payments/${paymentId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.message ?? "Could not undo the payment");
      return;
    }
    load();
  }

  async function closeMonth() {
    const res = await fetch(`/api/months/${month}/close`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      alert(data.message ?? "Could not close the month");
      return;
    }
    const unpaidList: string[] = data.unpaid ?? [];
    if (unpaidList.length > 0) {
      const proceed = confirm(
        `Not paid yet: ${unpaidList.join(", ")}. Close the month anyway?`
      );
      if (!proceed) {
        // The month is already closed by the API; reopen immediately.
        await fetch(`/api/months/${month}/reopen`, { method: "POST" });
        return;
      }
    }
    load();
  }

  async function reopenMonth() {
    if (!confirm("Reopen this month? It will be recalculated with current rules.")) return;
    const res = await fetch(`/api/months/${month}/reopen`, { method: "POST" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.message ?? "Could not reopen the month");
      return;
    }
    load();
  }

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-16 pt-16">
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Report</h1>
        <span className="text-secondary-text">{month}</span>
      </div>

      {view.status === "closed" ? (
        <p className="mt-2 text-sm text-secondary-text">
          Closed{view.closedAt ? ` on ${new Date(view.closedAt).toLocaleDateString()}` : ""}
          {view.reopenedAt ? `, then reopened` : ""}
        </p>
      ) : view.reopenedAt ? (
        <p className="mt-2 text-sm text-secondary-text">
          Reopened, may change
        </p>
      ) : (
        <p className="mt-2 text-sm text-secondary-text">Open, may change</p>
      )}

      {view.manager && view.unpaid.length > 0 && (
        <div className="mt-4 rounded-md border border-amber/40 bg-amber/10 p-3">
          <p className="text-sm font-medium text-amber">Not paid yet</p>
          <p className="mt-1 text-sm text-amber">{view.unpaid.join(", ")}</p>
        </div>
      )}

      {/* Manager: mark payments (person-to-manager, outside the app) */}
      {view.manager && view.status === "open" && (
        <section className="mt-4">
          <h2 className="text-lg font-semibold">Payments</h2>
          <p className="mt-1 text-sm text-secondary-text">
            People pay you outside the app. Mark what you received.
          </p>
          <ul className="mt-3 space-y-2">
            {view.people
              .filter((p) => p.visible)
              .map((p) => (
                <li key={p.personId} className="flex min-h-12 items-center justify-between gap-2">
                  <span>
                    {p.nickname}
                    {p.balanceSen > 0 ? (
                      <span className="tnum ml-2 text-sm text-amber">
                        owes {rm(p.balanceSen)}
                      </span>
                    ) : (
                      <span className="ml-2 text-sm text-ledger">paid</span>
                    )}
                  </span>
                  {p.balanceSen > 0 && (
                    <button
                      type="button"
                      className="min-h-12 rounded-md border border-hairline px-4 text-sm font-medium active:bg-muted"
                      onClick={() => markPaid(p.personId, p.balanceSen)}
                    >
                      Mark {rm(p.balanceSen)} paid
                    </button>
                  )}
                </li>
              ))}
          </ul>
          {view.payments && view.payments.length > 0 && (
            <ul className="mt-4 space-y-2">
              {view.payments.map((pay) => (
                <li key={pay.id} className="flex min-h-12 items-center justify-between gap-2">
                  <span className="text-sm text-secondary-text">
                    {pay.nickname} paid <span className="tnum">{rm(pay.amountSen)}</span>
                  </span>
                  <button
                    type="button"
                    className="min-h-12 rounded-md border border-hairline px-4 text-sm font-medium active:bg-muted"
                    onClick={() => undoPayment(pay.id)}
                  >
                    Undo
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* People */}
      <section className="rule-dotted mt-8 pt-6">
        <ul className="space-y-6">
          {view.people.map((p) => (
            <li key={p.personId}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-lg font-semibold">{p.nickname}</span>
                {p.visible ? (
                  <span className={`tnum text-lg font-semibold ${p.balanceSen > 0 ? "text-amber" : "text-ledger"}`}>
                    {p.balanceSen > 0 ? rm(p.balanceSen) : "paid"}
                  </span>
                ) : (
                  <span className="text-sm text-secondary-text">hidden</span>
                )}
              </div>

              {p.visible && (
                <>
                  <dl className="mt-2 grid gap-1 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-secondary-text">Shares</dt>
                      <dd className="tnum">{rm(p.dueSen - p.feeLines.reduce((s, f) => s + f.amountSen, 0))}</dd>
                    </div>
                    {p.feeLines.map((f, i) => (
                      <div key={i} className="flex justify-between">
                        <dt className="text-secondary-text">{f.label}</dt>
                        <dd className="tnum">{rm(f.amountSen)}</dd>
                      </div>
                    ))}
                    <div className="flex justify-between">
                      <dt className="text-secondary-text">Paid</dt>
                      <dd className="tnum">{rm(p.paidSen)}</dd>
                    </div>
                  </dl>

                  {p.shares.length > 0 && (
                    <button
                      type="button"
                      className="mt-2 min-h-12 w-full text-left text-sm font-medium text-ledger underline"
                      onClick={() =>
                        setExpanded((e) => ({ ...e, [p.personId]: !e[p.personId] }))
                      }
                      aria-expanded={expanded[p.personId] ?? false}
                    >
                      {expanded[p.personId] ? "Hide" : "Why do I pay this?"}
                    </button>
                  )}

                  {expanded[p.personId] && (
                    <ul className="mt-1 space-y-3">
                      {p.shares.map((s, i) => (
                        <li key={i} className="text-sm">
                          <div className="flex justify-between">
                            <span>{s.billLabel}</span>
                            <span className="tnum">{rm(s.amountSen)}</span>
                          </div>
                          <ul className="mt-0.5 space-y-0.5">
                            {s.why.map((line, j) => (
                              <li key={j} className="text-secondary-text">{line}</li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* House totals: receipt style */}
      <section className="rule-dotted mt-8 pt-6">
        <h2 className="text-lg font-semibold">This house</h2>
        <dl className="mt-4 grid gap-1">
          <div className="flex justify-between">
            <dt>Bills</dt>
            <dd className="tnum">{rm(view.house.billsTotalSen)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Shares</dt>
            <dd className="tnum">{rm(view.house.sharesTotalSen)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Fees</dt>
            <dd className="tnum">{rm(view.house.feesTotalSen)}</dd>
          </div>
          {view.house.surplusSen > 0 && (
            <div className="flex justify-between">
              <dt>Rounding surplus</dt>
              <dd className="tnum">{rm(view.house.surplusSen)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>Collected so far</dt>
            <dd className="tnum">{rm(view.house.collectedSen)}</dd>
          </div>
          <div className="rule-dotted mt-2 flex justify-between pt-2 font-semibold">
            <dt>Charged over bills</dt>
            <dd className="tnum">{rm(difference)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-sm text-secondary-text">
          Charged means shares plus fees, after the rounding surplus.
        </p>
      </section>

      <div className="mt-8">
        {view.manager && view.status === "open" && (
          <button
            type="button"
            className="min-h-12 w-full rounded-md border border-hairline px-4 text-base font-medium active:bg-muted"
            onClick={closeMonth}
          >
            Close this month
          </button>
        )}
        {view.manager && view.status === "closed" && (
          <button
            type="button"
            className="min-h-12 w-full rounded-md border border-hairline px-4 text-base font-medium active:bg-muted"
            onClick={reopenMonth}
          >
            Reopen this month
          </button>
        )}
      </div>

      <div className="mt-4">
        <Link href={`/house?month=${month}`} className="underline">
          Back to my house
        </Link>
      </div>
    </main>
  );
}

export default function ReportPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-md px-6 pt-16">
          <h1 className="text-3xl font-semibold tracking-tight">Report</h1>
          <p className="mt-4 text-secondary-text">Loading...</p>
        </main>
      }
    >
      <ReportBody />
    </Suspense>
  );
}
