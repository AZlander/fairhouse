"use client";

// Bills list for the month (section 7). Manager adds, edits, deletes.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";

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

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

function BillsList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const month = searchParams.get("month") ?? "";
  const [bills, setBills] = useState<BillRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  async function remove(bill: BillRow) {
    if (!confirm(`Delete "${bill.label}"? Its shares go with it.`)) return;
    const res = await fetch(`/api/bills/${bill.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.message ?? "Could not delete that bill");
      return;
    }
    load();
  }

  if (!month) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Bills</h1>
        <p className="mt-4 text-secondary-text">Pick a month on your house page first.</p>
        <Link href="/house" className="mt-6 underline">Back to my house</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-16 pt-16">
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Bills</h1>
        <span className="text-secondary-text">{month}</span>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-error/30 bg-error/5 p-3 text-sm text-error">
          {error}
        </p>
      )}

      <div className="rule-dotted mt-8 pt-6">
        {bills === null ? (
          <p className="text-secondary-text">Loading...</p>
        ) : bills.length === 0 ? (
          <div>
            <p className="text-secondary-text">No bills yet this month.</p>
            {isManager && (
              <p className="mt-2 text-sm text-secondary-text">
                Add the rent, electricity and water as they arrive.
              </p>
            )}
          </div>
        ) : (
          <ul className="space-y-3">
            {bills.map((b) => {
              const typeLabel = BILL_TYPES.find((t) => t.value === b.type)?.label ?? b.type;
              return (
                <li key={b.id} className="min-h-12">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/house/bills/${b.id}`} className="flex-1">
                      <span className="font-medium">{b.label}</span>
                      <span className="ml-2 text-sm text-secondary-text">{typeLabel}</span>
                      <span className="tnum ml-2">{rm(b.amountSen)}</span>
                      <span className="ml-2 text-sm text-secondary-text">
                        {b.members.length} sharing
                      </span>
                    </Link>
                    {isManager && (
                      <Button variant="ghost" size="sm" onClick={() => remove(b)}>
                        Delete
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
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

      <div className="mt-6">
        <Link href={`/house?month=${month}`} className="underline">
          Back to my house
        </Link>
      </div>
    </main>
  );
}

export default function BillsPage() {
  return (
    <Suspense fallback={
      <main className="mx-auto w-full max-w-md px-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Bills</h1>
        <p className="mt-4 text-secondary-text">Loading...</p>
      </main>
    }>
      <BillsList />
    </Suspense>
  );
}
