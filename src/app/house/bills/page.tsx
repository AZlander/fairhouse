"use client";

// Bills list for the month (section 7). Manager adds; editing and
// deleting happen on the bill's own page, so only the manager's rows
// link there. Housemates see the same rows as plain text. The bill's
// type shows only when the label does not already say it.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { monthLabel, currentMonthKL } from "@/lib/months";
import { rm } from "@/lib/money";
import MonthSelect from "@/components/MonthSelect";

type BillRow = {
  id: string;
  month: string;
  type: string;
  label: string;
  amountSen: number;
  method: string;
  version: number;
  members: string[];
};

const BILL_TYPES: Array<{ value: string; label: string }> = [
  { value: "rent", label: "Rent" },
  { value: "electricity", label: "Electricity" },
  { value: "water", label: "Water" },
  { value: "wifi", label: "Wifi" },
  { value: "groceries", label: "Groceries" },
  { value: "other", label: "Other" },
];

function typeLabelOf(type: string): string {
  return BILL_TYPES.find((t) => t.value === type)?.label ?? type;
}

// Show the type only when the label does not already say it, e.g.
// "December electricity" needs no extra "Electricity".
function showsType(label: string, type: string): boolean {
  return !label.toLowerCase().includes(typeLabelOf(type).toLowerCase());
}


function BillsList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawMonth = searchParams.get("month") ?? "";
  // No or bad ?month= falls back to the current month in Malaysia, so the
  // tab bar and direct links always land on real data.
  const month = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : currentMonthKL();
  const [bills, setBills] = useState<BillRow[] | null>(null);
  const [isManager, setIsManager] = useState(false);

  const load = useCallback(async () => {
    if (!month) return;
    const res = await fetch(`/api/bills?month=${month}`);
    if (res.status === 401) {
      router.push("/");
      return;
    }
    const data = await res.json();
    setBills(data.bills ?? []);
    // manager flag comes from the ability to see setup
    const setupRes = await fetch("/api/house/setup");
    setIsManager(setupRes.ok);
  }, [month, router]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-24 pt-4">
      <MonthSelect
        aria-label="Month"
        value={month}
        onValueChange={(m) => router.push(`/house/bills?month=${m}`)}
      />

      <div className="flex items-baseline justify-between pt-4">
        <h1 className="text-2xl font-semibold tracking-tight">Bills</h1>
        <span className="text-secondary-text">{monthLabel(month)}</span>
      </div>

      <div className="pt-4">
        {bills === null ? (
          <p className="text-secondary-text">Loading...</p>
        ) : bills.length === 0 ? (
          <div className="rule-dotted pt-6">
            <p className="text-secondary-text">No bills this month yet.</p>
            {isManager && (
              <p className="mt-1 text-sm text-secondary-text">
                Add the rent, electricity and water as they arrive.
              </p>
            )}
          </div>
        ) : (
          <ul className="rule-dotted pt-2">
            {bills.map((b) => (
              <li key={b.id} className="min-h-12">
                {isManager ? (
                  <Link
                    href={`/house/bills/${b.id}`}
                    className="flex min-h-12 items-center justify-between gap-2 border-b border-hairline active:bg-muted last:border-b-0"
                  >
                    <span className="min-w-0">
                      <span className="font-medium">{b.label || typeLabelOf(b.type)}</span>
                      {showsType(b.label, b.type) && (
                        <span className="ml-2 text-sm text-secondary-text">
                          {typeLabelOf(b.type)}
                        </span>
                      )}
                      <span className="tnum ml-2">{rm(b.amountSen)}</span>
                      <span className="ml-2 text-sm text-secondary-text">
                        {b.members.length} sharing
                      </span>
                    </span>
                    <span aria-hidden className="text-secondary-text">›</span>
                  </Link>
                ) : (
                  // Housemates cannot edit bills: the row is plain text,
                  // not a link that would only redirect them home.
                  <span className="flex min-h-12 items-center gap-2 border-b border-hairline last:border-b-0">
                    <span className="min-w-0">
                      <span className="font-medium">{b.label || typeLabelOf(b.type)}</span>
                      {showsType(b.label, b.type) && (
                        <span className="ml-2 text-sm text-secondary-text">
                          {typeLabelOf(b.type)}
                        </span>
                      )}
                      <span className="tnum ml-2">{rm(b.amountSen)}</span>
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {isManager && (
        <div className="mt-8">
          <Link
            href={`/house/bills/new?month=${month}`}
            className="flex h-12 w-full items-center justify-center rounded-md bg-primary text-base font-medium text-primary-foreground active:bg-primary/90"
          >
            Add a bill
          </Link>
        </div>
      )}
    </main>
  );
}

export default function BillsPage() {
  return (
    <Suspense fallback={
      <main className="mx-auto w-full max-w-md px-6 pb-24 pt-4">
        <h1 className="text-2xl font-semibold tracking-tight">Bills</h1>
        <p className="mt-4 text-secondary-text">Loading...</p>
      </main>
    }>
      <BillsList />
    </Suspense>
  );
}
