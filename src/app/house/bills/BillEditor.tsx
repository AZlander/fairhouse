"use client";

// Shared bill editor: month, type, label, amount, method, members, config.
// Live preview of everyone's share before saving, with "Why do I pay
// this?" lines. All splits run on the server through src/engine.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export type PersonOption = { id: string; nickname: string; active: boolean };

type PreviewShare = {
  personId: string;
  nickname: string;
  amountSen: number;
  why: string[];
};

type Preview = {
  shares: PreviewShare[];
  surplusSen: number | null;
  acGapSen: number | null;
  warning: string | null;
};

const BILL_TYPES = [
  { value: "rent", label: "Rent" },
  { value: "electricity", label: "Electricity" },
  { value: "water", label: "Water" },
  { value: "wifi", label: "Wifi" },
  { value: "groceries", label: "Groceries" },
  { value: "other", label: "Other" },
] as const;

const METHODS = [
  { value: "equal", label: "Equal", hint: "Everyone pays the same" },
  { value: "adjusted", label: "Rent with adjustments", hint: "Equal plus each place's adjustment" },
  { value: "pools", label: "Pools (house rule)", hint: "Shared, AC and non-AC percentages" },
  { value: "gap", label: "AC gap", hint: "Equal plus a fixed AC difference" },
  { value: "percent", label: "Percentages", hint: "Set each person's share" },
  { value: "custom", label: "Custom amounts", hint: "Type each person's amount" },
] as const;

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

function parseRM(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

export type BillFormState = {
  month: string;
  type: string;
  label: string;
  amount: string;
  method: string;
  memberIds: string[];
  config: Record<string, unknown>;
};

export function emptyBillState(month: string, type: string): BillFormState {
  return {
    month,
    type,
    label: "",
    amount: "",
    method: "equal",
    memberIds: [],
    config: {},
  };
}

export default function BillEditor({
  mode,
  billId,
  version,
  initial,
  people,
  nicknames,
  allSelected,
}: {
  mode: "new" | "edit";
  billId?: string;
  version?: number;
  initial: BillFormState;
  people: PersonOption[];
  nicknames: Record<string, string>;
  allSelected?: string[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const monthParam = searchParams.get("month") ?? initial.month;

  const [state, setState] = useState<BillFormState>(() => ({
    ...initial,
    month: initial.month || monthParam,
    memberIds: mode === "new" ? (allSelected ?? []) : initial.memberIds,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const update = (patch: Partial<BillFormState>) =>
    setState((s) => ({ ...s, ...patch }));

  const amountSen = useMemo(() => parseRM(state.amount), [state.amount]);

  const payload = useCallback((): Record<string, unknown> | null => {
    if (amountSen === null || amountSen <= 0) return null;
    return {
      month: state.month,
      type: state.type,
      label: state.label.trim(),
      amountSen,
      method: state.method,
      memberIds: state.memberIds,
      config: state.config,
    };
  }, [state, amountSen]);

  const runPreview = useCallback(async () => {
    const body = payload();
    if (!body || !state.label.trim() || state.memberIds.length === 0) {
      setPreview(null);
      setPreviewError(null);
      return;
    }
    try {
      const res = await fetch("/api/bills/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setPreview(null);
        setPreviewError(data.message ?? "The preview could not run");
        return;
      }
      setPreviewError(null);
      setPreview(data);
    } catch {
      // network hiccup: keep the last preview, try again on next change
    }
  }, [payload, state.label, state.memberIds]);

  // Debounced live preview: 500ms after any change.
  useEffect(() => {
    const t = setTimeout(runPreview, 500);
    return () => clearTimeout(t);
  }, [runPreview]);

  async function save() {
    const body = payload();
    if (!body) {
      setError("Enter the amount as ringgit, like 150 or 63.40");
      return;
    }
    if (!state.label.trim()) {
      setError("Give the bill a label");
      return;
    }
    if (state.memberIds.length === 0) {
      setError("Choose at least one person");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let res: Response;
      if (mode === "new") {
        res = await fetch("/api/bills", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } else {
        res = await fetch(`/api/bills/${billId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ version, bill: body }),
        });
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not save the bill");
        return;
      }
      router.push(`/house/bills?month=${state.month}`);
    } catch {
      setError("Could not save the bill");
    } finally {
      setSaving(false);
    }
  }

  const activePeople = people.filter((p) => p.active);
  const nameOf = (id: string) => nicknames[id] ?? id.slice(-4);

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-16 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">
        {mode === "new" ? "Add a bill" : "Edit bill"}
      </h1>

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-error/30 bg-error/5 p-3 text-sm text-error">
          {error}
        </p>
      )}

      <form
        className="rule-dotted mt-8 grid gap-4 pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field>
          <FieldLabel htmlFor="bill-month">Month</FieldLabel>
          <input
            id="bill-month"
            type="month"
            value={state.month}
            onChange={(e) => update({ month: e.target.value })}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="bill-type">Type</FieldLabel>
          <select
            id="bill-type"
            value={state.type}
            onChange={(e) => update({ type: e.target.value })}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          >
            {BILL_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </Field>

        <Field>
          <FieldLabel htmlFor="bill-label">Label</FieldLabel>
          <Input
            id="bill-label"
            value={state.label}
            onChange={(e) => update({ label: e.target.value })}
            placeholder="e.g. December electricity"
            maxLength={60}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="bill-amount">Amount (RM)</FieldLabel>
          <Input
            id="bill-amount"
            value={state.amount}
            onChange={(e) => update({ amount: e.target.value })}
            inputMode="decimal"
            placeholder="e.g. 150.00"
          />
        </Field>

        <Field>
          <FieldLabel>Split method</FieldLabel>
          <select
            aria-label="Split method"
            value={state.method}
            onChange={(e) => update({ method: e.target.value, config: {} })}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          >
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
          <p className="text-sm text-secondary-text">
            {METHODS.find((m) => m.value === state.method)?.hint}
          </p>
        </Field>

        <MethodConfig state={state} update={update} nameOf={nameOf} />

        <Field>
          <FieldLabel>Who shares this bill</FieldLabel>
          <ul className="grid gap-1">
            {activePeople.map((p) => (
              <li key={p.id} className="flex min-h-12 items-center gap-3">
                <Checkbox
                  id={`member-${p.id}`}
                  checked={state.memberIds.includes(p.id)}
                  onCheckedChange={(v) =>
                    update({
                      memberIds:
                        v === true
                          ? [...state.memberIds, p.id]
                          : state.memberIds.filter((id) => id !== p.id),
                    })
                  }
                />
                <Label htmlFor={`member-${p.id}`} className="font-normal">
                  {p.nickname}
                </Label>
              </li>
            ))}
          </ul>
        </Field>

        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={saving}>
          {saving ? "Saving..." : "Save bill"}
        </Button>
      </form>

      {/* Live preview */}
      <section className="rule-dotted mt-8 pt-6" aria-live="polite">
        <h2 className="text-lg font-semibold">Preview</h2>
        {previewError && (
          <p className="mt-2 text-sm text-error">{previewError}</p>
        )}
        {preview && (
          <>
            {preview.warning && (
              <p role="alert" className="mt-2 rounded-md border border-amber/40 bg-amber/10 p-3 text-sm text-amber">
                {preview.warning}
              </p>
            )}
            <ul className="mt-4 space-y-4">
              {preview.shares.map((s) => (
                <li key={s.personId}>
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium">{s.nickname}</span>
                    <span className="tnum">{rm(s.amountSen)}</span>
                  </div>
                  <ul className="mt-1 space-y-0.5">
                    {s.why.map((line, i) => (
                      <li key={i} className="text-sm text-secondary-text">{line}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            {preview.surplusSen !== null && preview.surplusSen > 0 && (
              <p className="mt-4 text-sm text-secondary-text">
                Rounding surplus: <span className="tnum">{rm(preview.surplusSen)}</span> over the bill.
              </p>
            )}
            {preview.acGapSen !== null && (
              <p className="mt-1 text-sm text-secondary-text">
                AC difference: <span className="tnum">{rm(preview.acGapSen)}</span> per person.
              </p>
            )}
          </>
        )}
        {!preview && !previewError && (
          <p className="mt-2 text-sm text-secondary-text">
            Fill in the bill to see everyone&apos;s share.
          </p>
        )}
      </section>

      <div className="mt-8">
        <Button variant="link" onClick={() => router.back()} className="text-base">
          Cancel
        </Button>
      </div>
    </main>
  );
}

function MethodConfig({
  state,
  update,
  nameOf,
}: {
  state: BillFormState;
  update: (patch: Partial<BillFormState>) => void;
  nameOf: (id: string) => string;
}) {
  if (state.method === "pools") {
    const c = state.config as { sharedBp?: number; acBp?: number; nonacBp?: number };
    const setBp = (key: string, value: string) => {
      const num = Math.round(parseFloat(value || "0") * 100);
      update({ config: { ...state.config, [key]: Number.isNaN(num) ? 0 : num } });
    };
    const total = (c.sharedBp ?? 0) + (c.acBp ?? 0) + (c.nonacBp ?? 0);
    return (
      <Field>
        <FieldLabel>Percentages</FieldLabel>
        <div className="grid gap-2">
          <LabeledInput label="Shared %" value={(c.sharedBp ?? 0) / 100} onChange={(v) => setBp("sharedBp", v)} />
          <LabeledInput label="AC %" value={(c.acBp ?? 0) / 100} onChange={(v) => setBp("acBp", v)} />
          <LabeledInput label="Non-AC %" value={(c.nonacBp ?? 0) / 100} onChange={(v) => setBp("nonacBp", v)} />
          <p className="text-sm text-secondary-text">
            {total === 10000 ? "Totals 100%" : `Totals ${total / 100}% — must be 100%`}
          </p>
        </div>
      </Field>
    );
  }

  if (state.method === "gap") {
    const c = state.config as { gapSen?: number };
    return (
      <Field>
        <FieldLabel>AC difference (RM, per AC person)</FieldLabel>
        <Input
          inputMode="decimal"
          value={c.gapSen !== undefined ? (c.gapSen / 100).toString() : ""}
          onChange={(e) => {
            const sen = parseRM(e.target.value);
            update({ config: { ...state.config, gapSen: sen ?? 0 } });
          }}
          placeholder="e.g. 10"
        />
      </Field>
    );
  }

  if (state.method === "percent") {
    const c = state.config as { percents?: Record<string, number> };
    const percents = c.percents ?? {};
    const total = state.memberIds.reduce((s, id) => s + (percents[id] ?? 0), 0);
    return (
      <Field>
        <FieldLabel>Each person&apos;s percentage</FieldLabel>
        <div className="grid gap-2">
          {state.memberIds.map((id) => (
            <LabeledInput
              key={id}
              label={nameOf(id)}
              value={(percents[id] ?? 0) / 100}
              onChange={(v) => {
                const num = Math.round(parseFloat(v || "0") * 100);
                update({
                  config: {
                    ...state.config,
                    percents: { ...percents, [id]: Number.isNaN(num) ? 0 : num },
                  },
                });
              }}
            />
          ))}
          <p className="text-sm text-secondary-text">
            {total === 10000 ? "Totals 100%" : `Totals ${(total / 100).toFixed(2)}% — must be 100%`}
          </p>
        </div>
      </Field>
    );
  }

  if (state.method === "custom") {
    const c = state.config as { amounts?: Record<string, number> };
    const amounts = c.amounts ?? {};
    return (
      <Field>
        <FieldLabel>Each person&apos;s amount (RM)</FieldLabel>
        <div className="grid gap-2">
          {state.memberIds.map((id) => (
            <LabeledInput
              key={id}
              label={nameOf(id)}
              value={amounts[id] !== undefined ? amounts[id] / 100 : 0}
              onChange={(v) => {
                const sen = parseRM(v);
                update({
                  config: { ...state.config, amounts: { ...amounts, [id]: sen ?? 0 } },
                });
              }}
            />
          ))}
        </div>
      </Field>
    );
  }

  return null;
}

function LabeledInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Label className="w-32 shrink-0 font-normal">{label}</Label>
      <Input
        inputMode="decimal"
        value={String(value)}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
