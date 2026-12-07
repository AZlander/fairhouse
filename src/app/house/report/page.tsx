"use client";

// Report screen (section 7): everyone's totals, breakdown, house totals.
// The manager records payments inside each person's section, so each
// person appears once: status label next to the name, a "Record payment"
// button with an editable amount, and that person's payments with undo.
// Individual amounts appear only when the server says they are visible
// (5.8).
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import StatusPill from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { monthLabel, currentMonthKL } from "@/lib/months";
import { parseRM, rm } from "@/lib/money";
import MonthSelect from "@/components/MonthSelect";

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

type PaymentView = {
  id: string;
  personId: string;
  nickname: string;
  amountSen: number;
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
  payments?: PaymentView[];
};


function ReportBody() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawMonth = searchParams.get("month") ?? "";
  // No or bad ?month= falls back to the current month in Malaysia, so the
  // tab bar and direct links always land on real data.
  const month = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : currentMonthKL();
  const [view, setView] = useState<ReportView | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  // Person whose "Record payment" form is open.
  const [payOpen, setPayOpen] = useState<string | null>(null);
  // Payment id whose Undo is in its confirm step.
  const [undoOpen, setUndoOpen] = useState<string | null>(null);
  // Close-the-month confirm panel: shown only when someone is unpaid.
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [closing, setClosing] = useState(false);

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

  useEffect(() => {
    if (!savedMsg) return;
    const t = setTimeout(() => setSavedMsg(null), 1500);
    return () => clearTimeout(t);
  }, [savedMsg]);

  if (!view) {
    return (
      <main className="mx-auto w-full max-w-md px-6 pb-24 pt-4">
        <h1 className="text-2xl font-semibold tracking-tight">Report</h1>
        <p className="mt-4 text-secondary-text">Loading...</p>
      </main>
    );
  }

  const charged = view.house.sharesTotalSen + view.house.feesTotalSen;
  const difference = charged - view.house.billsTotalSen - view.house.surplusSen;
  // Overpaid names and total: manager only, and only people whose
  // individual amounts are visible (5.8) — same rule as the rows above.
  const overpaidPeople = view.manager
    ? view.people.filter((p) => p.visible && p.balanceSen < 0)
    : [];
  const overpaid = overpaidPeople.map(
    (p) => `${p.nickname} ${rm(-p.balanceSen)}`
  );
  const overpaidTotal = overpaidPeople.reduce(
    (s, p) => s + -p.balanceSen,
    0
  );
  // People with a balance left, from the report already on screen.
  const unpaidBeforeClose = view.unpaid;
  const paymentsByPerson = new Map<string, PaymentView[]>();
  for (const pay of view.payments ?? []) {
    const list = paymentsByPerson.get(pay.personId) ?? [];
    list.push(pay);
    paymentsByPerson.set(pay.personId, list);
  }

  async function recordPayment(person: PersonView, amountSen: number) {
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month, personId: person.personId, amountSen }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.message ?? "Could not record that payment");
      return;
    }
    setPayOpen(null);
    setError(null);
    setSavedMsg("Saved");
    await load();
  }

  async function undoPayment(paymentId: string) {
    const res = await fetch(`/api/payments/${paymentId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.message ?? "Could not undo the payment");
      return;
    }
    setUndoOpen(null);
    setError(null);
    setSavedMsg("Saved");
    await load();
  }

  // Unpaid names worked out from the report already on screen, so the
  // close is confirmed BEFORE any API call, never closed-then-reopened.
  function askCloseMonth() {
    if (unpaidBeforeClose.length > 0) {
      setConfirmingClose(true);
      return;
    }
    closeMonth();
  }

  async function closeMonth() {
    setClosing(true);
    try {
      const res = await fetch(`/api/months/${month}/close`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not close the month");
        return;
      }
      setConfirmingClose(false);
      setError(null);
      await load();
    } finally {
      setClosing(false);
    }
  }

  async function reopenMonth() {
    if (!confirm("Reopen this month? It will be recalculated with current rules.")) return;
    const res = await fetch(`/api/months/${month}/reopen`, { method: "POST" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.message ?? "Could not reopen the month");
      return;
    }
    setError(null);
    load();
  }

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-24 pt-4">
      <MonthSelect
        aria-label="Month"
        value={month}
        onValueChange={(m) => router.push(`/house/report?month=${m}`)}
      />

      <div className="flex items-baseline justify-between pt-4">
        <h1 className="text-2xl font-semibold tracking-tight">Report</h1>
        <span className="text-secondary-text">{monthLabel(month)}</span>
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

      {savedMsg && (
        <p role="status" className="mt-4 rounded-md border border-ledger/30 bg-ledger/5 p-3 text-sm font-medium text-ledger">
          {savedMsg}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-error/30 bg-error/5 p-3 text-sm text-error">
          {error}
        </p>
      )}

      {view.manager && view.unpaid.length > 0 && view.status === "open" && (
        <div className="mt-4 rounded-md border border-amber/40 bg-amber/10 p-3">
          <p className="text-sm font-medium text-amber">Not paid yet</p>
          <p className="mt-1 text-sm text-amber">{view.unpaid.join(", ")}</p>
        </div>
      )}

      {/* People: each person appears once, with their payments */}
      <section className="rule-dotted mt-6 pt-6">
        {view.house.billsTotalSen === 0 && view.house.feesTotalSen === 0 ? (
          <p className="text-secondary-text">Nothing to split yet.</p>
        ) : (
          <ul className="space-y-6">
            {view.people.map((p) => (
              <PersonSection
                key={p.personId}
                person={p}
                payments={paymentsByPerson.get(p.personId) ?? []}
                manager={view.manager}
                open={view.status === "open"}
                expanded={expanded[p.personId] ?? false}
                onToggleExpanded={() =>
                  setExpanded((e) => ({ ...e, [p.personId]: !e[p.personId] }))
                }
                payOpen={payOpen === p.personId}
                onOpenPay={() => {
                  setPayOpen(p.personId);
                  setUndoOpen(null);
                }}
                onRecord={(amountSen) => recordPayment(p, amountSen)}
                onClosePay={() => setPayOpen(null)}
                undoOpen={undoOpen}
                onAskUndo={setUndoOpen}
                onUndo={undoPayment}
              />
            ))}
          </ul>
        )}
      </section>

      {/* House totals: receipt style */}
      <section className="rule-dotted mt-6 pt-6">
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
          {overpaid.length > 0 && (
            <>
              <div className="flex justify-between">
                <dt>Overpaid</dt>
                <dd className="tnum">{rm(overpaidTotal)}</dd>
              </div>
              <p className="text-sm text-secondary-text">
                Overpaid by: {overpaid.join(", ")}
              </p>
            </>
          )}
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
        {view.manager && view.status === "open" && !confirmingClose && (
          <button
            type="button"
            className="min-h-12 w-full rounded-md border border-hairline px-4 text-base font-medium active:bg-muted"
            onClick={askCloseMonth}
          >
            Close this month
          </button>
        )}
        {view.manager && view.status === "open" && confirmingClose && (
          <div className="rounded-md border border-amber/40 bg-amber/10 p-3">
            <p className="text-sm font-medium text-amber">
              Not paid yet: {unpaidBeforeClose.join(", ")}. Close the month
              anyway?
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                variant="outline"
                className="h-10 px-4"
                onClick={() => setConfirmingClose(false)}
                disabled={closing}
              >
                Keep it open
              </Button>
              <Button
                className="h-10 px-4"
                onClick={closeMonth}
                disabled={closing}
              >
                {closing ? "Closing..." : "Close month"}
              </Button>
            </div>
          </div>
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

// One person: status label, breakdown, "Why?" lines, and the manager's
// payment controls (record form and undo) inside the same section.
function PersonSection({
  person: p,
  payments,
  manager,
  open,
  expanded,
  onToggleExpanded,
  payOpen,
  onOpenPay,
  onRecord,
  onClosePay,
  undoOpen,
  onAskUndo,
  onUndo,
}: {
  person: PersonView;
  payments: PaymentView[];
  manager: boolean;
  open: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  payOpen: boolean;
  onOpenPay: () => void;
  onRecord: (amountSen: number) => void;
  onClosePay: () => void;
  undoOpen: string | null;
  onAskUndo: (paymentId: string | null) => void;
  onUndo: (paymentId: string) => void;
}) {
  const [amountText, setAmountText] = useState(() =>
    (p.balanceSen / 100).toFixed(2)
  );

  useEffect(() => {
    if (payOpen) setAmountText((p.balanceSen / 100).toFixed(2));
  }, [payOpen, p.balanceSen]);

  function submit() {
    const sen = parseRM(amountText);
    if (sen === null || sen <= 0) return; // the Record button stays disabled
    onRecord(sen);
  }

  const canRecord = manager && open && p.visible && p.balanceSen > 0;

  return (
    <li>
      {/* Compact row: name left; status pill and small Record button right */}
      <div className="flex min-h-12 items-center justify-between gap-2">
        <span className="min-w-0 font-medium">{p.nickname}</span>
        <span className="flex shrink-0 items-center gap-2">
          {p.visible ? (
            p.balanceSen > 0 ? (
              <StatusPill tone="unpaid">Unpaid: {rm(p.balanceSen)}</StatusPill>
            ) : p.balanceSen < 0 ? (
              <StatusPill tone="over">Overpaid: {rm(-p.balanceSen)}</StatusPill>
            ) : (
              <StatusPill tone="paid">✓ Paid</StatusPill>
            )
          ) : (
            <span className="text-sm text-secondary-text">hidden</span>
          )}
          {canRecord && !payOpen && (
            <Button variant="outline" size="sm" className="shrink-0" onClick={onOpenPay}>
              Record
            </Button>
          )}
        </span>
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
              onClick={onToggleExpanded}
              aria-expanded={expanded}
            >
              {expanded ? "Hide" : "Why do I pay this?"}
            </button>
          )}

          {expanded && (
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

          {/* Payments: person-to-manager, recorded here (section 5.5) */}
          {canRecord && payOpen && (
            <div className="mt-3 rounded-md border border-hairline p-3">
              <Field>
                <FieldLabel htmlFor={`pay-${p.personId}`}>
                  Amount received from {p.nickname} (RM)
                </FieldLabel>
                <Input
                  id={`pay-${p.personId}`}
                  inputMode="decimal"
                  value={amountText}
                  onChange={(e) => setAmountText(e.target.value)}
                  placeholder="e.g. 63.01"
                />
              </Field>
              <div className="mt-3 flex gap-2">
                <Button variant="outline" className="h-10 px-4" onClick={onClosePay}>
                  Cancel
                </Button>
                <Button
                  className="h-10 px-4"
                  onClick={submit}
                  disabled={
                    parseRM(amountText) === null || parseRM(amountText) === 0
                  }
                >
                  Record
                </Button>
              </div>
            </div>
          )}

          {manager && open && p.visible && payments.length > 0 && (
            <ul className="mt-2 space-y-2">
              {payments.map((pay) => (
                <li key={pay.id} className="flex min-h-12 items-center justify-between gap-2">
                  <span className="text-sm text-secondary-text">
                    Paid <span className="tnum">{rm(pay.amountSen)}</span>
                  </span>
                  {undoOpen === pay.id ? (
                    <span className="flex items-center gap-2">
                      <Button variant="link" className="text-sm" onClick={() => onAskUndo(null)}>
                        No
                      </Button>
                      <Button variant="link" className="text-sm text-error" onClick={() => onUndo(pay.id)}>
                        Undo?
                      </Button>
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onAskUndo(pay.id)}
                    >
                      Undo
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}

export default function ReportPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-md px-6 pb-24">
          <h1 className="text-2xl font-semibold tracking-tight">Report</h1>
          <p className="mt-4 text-secondary-text">Loading...</p>
        </main>
      }
    >
      <ReportBody />
    </Suspense>
  );
}
