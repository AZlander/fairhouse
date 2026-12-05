"use client";

// Interactive parts of the /house dashboard: the shared month
// navigation, the in-place "Why?" disclosure on each bill line, and the
// manager's "Record payment" control for an unpaid person. All amounts
// arrive as sen from the server; nothing is recomputed here.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MonthSelect from "@/components/MonthSelect";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

function parseRM(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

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

// One bill line: label, amount, and "Why?" which opens the stored
// explanation lines in place (section 5.5).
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
    <li className="min-h-12">
      <div className="flex min-h-12 items-center justify-between gap-2">
        <span className="min-w-0 font-medium">{billLabel}</span>
        <span className="tnum shrink-0">{rm(amountSen)}</span>
      </div>
      {why.length > 0 && (
        <>
          <button
            type="button"
            className="min-h-12 w-full text-left text-sm font-medium text-ledger underline"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide why" : "Why?"}
          </button>
          {open && (
            <ul className="space-y-0.5 pb-2 text-sm text-secondary-text">
              {why.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}

// The manager records a payment for an unpaid person (person-to-manager,
// section 5.5): the amount defaults to what they still owe.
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
    <li className="min-h-12 border-b border-hairline pb-3 last:border-b-0">
      <div className="flex min-h-12 items-center justify-between gap-2">
        <span className="font-medium">{nickname}</span>
        <span className="tnum text-sm font-medium text-amber">
          owes {rm(balanceSen)}
        </span>
      </div>
      {monthOpen ? (
        !open ? (
          <button
            type="button"
            className="min-h-12 w-full rounded-md border border-hairline px-4 text-left text-sm font-medium text-ledger active:bg-muted"
            onClick={() => setOpen(true)}
          >
            Record payment
          </button>
        ) : (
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
        )
      ) : (
        <p className="text-sm text-secondary-text">
          The month is closed; reopen it to record payments.
        </p>
      )}
    </li>
  );
}

// Link row helper used by the dashboard nav.
export function NavLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex h-12 w-full items-center justify-start rounded-md border border-hairline bg-card px-4 text-base font-medium active:bg-muted"
    >
      {children}
    </Link>
  );
}
