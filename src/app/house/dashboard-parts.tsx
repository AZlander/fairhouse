"use client";

// Interactive parts of the /house dashboard: the shared month
// navigation, the one-line "My bills" row with its in-place "Why?"
// disclosure, and the manager's compact "Record" control for an unpaid
// person. All amounts arrive as sen from the server; nothing is
// recomputed here.
import { useState } from "react";
import { useRouter } from "next/navigation";
import MonthSelect from "@/components/MonthSelect";
import StatusPill from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { parseRM, rm } from "@/lib/money";

// The shared month dropdown: changes navigate the dashboard to the
// chosen month, so every section below re-reads from the server.
export function MonthNav({ month }: { month: string }) {
  const router = useRouter();
  return (
    <MonthSelect
      aria-label="Month"
      value={month}
      onValueChange={(m) => router.push(`/house?month=${m}`)}
    />
  );
}

// One bill row: label, amount and "Why ›" on the same line; the stored
// explanation lines open in place under the row (section 5.5).
export function BillLineWithWhy({
  billLabel,
  amountSen,
  why,
}: {
  billLabel: string;
  amountSen: number;
  why: string[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-b border-hairline last:border-b-0">
      <div className="flex min-h-12 items-center justify-between gap-2">
        <span className="min-w-0 font-medium">{billLabel}</span>
        <span className="tnum shrink-0">{rm(amountSen)}</span>
        {why.length > 0 && (
          <button
            type="button"
            className="flex shrink-0 items-center gap-0.5 text-sm font-medium text-ledger"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            Why <span aria-hidden>›</span>
          </button>
        )}
      </div>
      {open && (
        <ul className="space-y-0.5 pb-2 text-sm text-secondary-text">
          {why.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

// The manager records a payment for an unpaid person (person-to-manager,
// section 5.5): compact one-line row, the amount form opens in place and
// defaults to what they still owe.
export function UnpaidPerson({
  month,
  personId,
  nickname,
  balanceSen,
  monthOpen,
}: {
  month: string;
  personId: string;
  nickname: string;
  balanceSen: number;
  monthOpen: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amountText, setAmountText] = useState(() =>
    (balanceSen / 100).toFixed(2)
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function record() {
    const sen = parseRM(amountText);
    if (sen === null || sen <= 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, personId, amountSen: sen }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? "Could not record that payment");
        return;
      }
      setOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="border-b border-hairline last:border-b-0">
      <div className="flex min-h-12 items-center justify-between gap-2">
        <span className="min-w-0 font-medium">{nickname}</span>
        <span className="flex shrink-0 items-center gap-2">
          <StatusPill tone="unpaid">owes {rm(balanceSen)}</StatusPill>
          {monthOpen && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setOpen(!open)}
            >
              {open ? "Close" : "Record"}
            </Button>
          )}
        </span>
      </div>
      {monthOpen ? (
        open && (
          <div className="pb-3">
            <div className="rounded-md border border-hairline p-3">
              <Field>
                <FieldLabel htmlFor={`pay-${personId}`}>
                  Amount received from {nickname} (RM)
                </FieldLabel>
                <Input
                  id={`pay-${personId}`}
                  inputMode="decimal"
                  value={amountText}
                  onChange={(e) => setAmountText(e.target.value)}
                  placeholder="e.g. 63.01"
                />
              </Field>
              {error && <p className="mt-2 text-sm text-error">{error}</p>}
              <div className="mt-3 flex gap-2">
                <Button
                  variant="outline"
                  className="h-10 px-4"
                  disabled={busy}
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  className="h-10 px-4"
                  disabled={busy || parseRM(amountText) === null || parseRM(amountText) === 0}
                  onClick={record}
                >
                  Record
                </Button>
              </div>
            </div>
          </div>
        )
      ) : (
        <p className="pb-2 text-sm text-secondary-text">
          The month is closed; reopen it to record payments.
        </p>
      )}
    </li>
  );
}
