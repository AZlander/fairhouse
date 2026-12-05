"use client";

// Full report rendering for a history month detail. Same content as the
// report screen, minus manager actions (this is a historical view).
import type { MonthReportView } from "@/server/report";
import { monthLabel } from "@/lib/months";

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

export default function ReportScreen({ view }: { view: MonthReportView }) {
  const charged = view.house.sharesTotalSen + view.house.feesTotalSen;
  const difference = charged - view.house.billsTotalSen - view.house.surplusSen;

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-16 pt-16">
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">{monthLabel(view.month)}</h1>
        <span className="text-sm text-secondary-text">
          {view.status === "closed" ? "Closed" : "Open, may change"}
        </span>
      </div>

      <section className="rule-dotted mt-8 pt-6">
        <ul className="space-y-4">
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
                <dl className="mt-2 grid gap-1 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-secondary-text">Due</dt>
                    <dd className="tnum">{rm(p.dueSen)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-secondary-text">Paid</dt>
                    <dd className="tnum">{rm(p.paidSen)}</dd>
                  </div>
                </dl>
              )}
            </li>
          ))}
        </ul>
      </section>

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
          <div className="flex justify-between">
            <dt>Collected</dt>
            <dd className="tnum">{rm(view.house.collectedSen)}</dd>
          </div>
          <div className="rule-dotted mt-2 flex justify-between pt-2 font-semibold">
            <dt>Charged over bills</dt>
            <dd className="tnum">{rm(difference)}</dd>
          </div>
        </dl>
      </section>

      <div className="mt-8">
        <a href="/house/history" className="underline">
          Back to history
        </a>
      </div>
    </main>
  );
}
