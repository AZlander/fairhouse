"use client";

// Settings (section 7): a guided setup in four steps — Rooms, People,
// Who lives where, then "Room differences and fees (optional)" — plus
// rounding and delete house. Manager only. A finished house can jump to
// any step from the top. The rent logic stays as decided in CONTEXT.md 4:
// total rent, equal by default, optional per-room RM adjustments; step 4
// shows what those numbers do (examples, a house summary and a live
// per-room rent preview computed by src/engine only).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import MonthSelect from "@/components/MonthSelect";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { splitBill } from "@/engine";
import type {
  Bill,
  Member,
  Person as EnginePerson,
  Place as EnginePlace,
} from "@/engine/types";
import { monthLabel } from "@/lib/months";
import { parseRM, parseSignedRM, rm } from "@/lib/money";

type Place = { id: string; label: string; has_ac: boolean };
type Person = { id: string; nickname: string; active: boolean; claimed: boolean };
type Occupancy = { id: string; person_id: string; place_id: string; from_month: string; to_month: string | null };
type Adjustment = { id: string; place_id: string; amount_sen: number; from_month: string };
type Fee = { id: string; person_id: string; label: string; amount_sen: number; from_month: string };
type Setup = {
  places: Place[];
  people: Person[];
  occupancies: Occupancy[];
  adjustments: Adjustment[];
  fees: Fee[];
  house: { name: string; rounding: string };
  currentMonth: string;
  rentAmountSen: number | null;
};

const monthNow = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

async function api(
  path: string,
  init: RequestInit
): Promise<{ ok: boolean; message?: string; needsReview?: NeedsReviewItem[] }> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, message: data.message, needsReview: data.needsReview };
}

type NeedsReviewItem = { billId: string; month: string; label: string };

const STEPS = [
  { key: "rooms", label: "Rooms" },
  { key: "people", label: "People" },
  { key: "lives-where", label: "Who lives where" },
  { key: "differences", label: "Room differences and fees (optional)" },
] as const;

type StepKey = (typeof STEPS)[number]["key"];

export default function SettingsPage() {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [step, setStep] = useState<StepKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsReview, setNeedsReview] = useState<NeedsReviewItem[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/house/setup");
    if (res.status === 401) {
      router.push("/");
      return;
    }
    if (res.status === 403) {
      router.push("/house");
      return;
    }
    const data = await res.json();
    setSetup(data);
    setStep((s) => s ?? nextStep(data));
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(
    fn: () => Promise<{ ok: boolean; message?: string; needsReview?: NeedsReviewItem[] }>,
    okNotice: string
  ) {
    setError(null);
    setNotice(null);
    const result = await fn();
    if (!result.ok) {
      setError(result.message ?? "That did not work");
      return;
    }
    setNotice(okNotice);
    setNeedsReview(result.needsReview ?? []);
    await load();
  }

  if (!setup) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-4">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-4 text-secondary-text">Loading...</p>
      </main>
    );
  }

  const { places, people, occupancies, adjustments, fees, house } = setup;
  const nicknameOf = (id: string) => people.find((p) => p.id === id)?.nickname ?? "?";
  const placeOf = (id: string) => places.find((p) => p.id === id)?.label ?? "?";

  // The plain sentence for the step in view.
  const stepSentence: Record<StepKey, string> = {
    rooms: "Add every room people sleep in, with or without AC. A living room with beds counts as a room too.",
    people: "Add everyone who shares the bills. Nicknames only.",
    "lives-where": "Put each person in their room, from the month they moved in. One room per person per month.",
    differences: "Skip this to split rent equally. Add room differences or fees only if your house has them.",
  };

  // Shown under the step that made the change when a bill could not be
  // re-split (e.g. someone was moved out of a month a bill still covers).
  const needsReviewNotice = (sectionStep: StepKey) =>
    sectionStep === step && needsReview.length > 0 ? (
      <div role="status" className="mt-4 rounded-md border border-error/30 bg-error/5 p-3 text-sm text-error">
        <p>These bills still use the old split. Open each one and update who it is for:</p>
        <ul className="mt-2 list-inside list-disc">
          {needsReview.map((item) => (
            <li key={item.billId}>
              <Link href={`/house/bills/${item.billId}`} className="underline">
                {item.label} ({monthLabel(item.month)})
              </Link>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-24 pt-4">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-2 text-secondary-text">
        Set up the house in four steps. Jump to any step below.
      </p>

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-error/30 bg-error/5 p-3 text-sm text-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-md border border-ledger/30 bg-accent p-3 text-sm text-accent-foreground">
          {notice}
        </p>
      )}

      {/* House summary: every room, who lives there, AC, adjustment */}
      {(places.length > 0 || people.length > 0) && (
        <section className="rule-dotted mt-8 pt-6">
          <h2 className="text-lg font-semibold">Your house</h2>
          {places.length > 0 && (
            <p className="mt-1 text-sm text-secondary-text">
              Tap a room to change who lives there.
            </p>
          )}
          {places.length === 0 ? (
            <p className="mt-2 text-sm text-secondary-text">No rooms yet.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {places.map((p) => {
                const residents = occupancies.filter(
                  (o) => o.place_id === p.id && !o.to_month
                );
                // The difference now in force: the latest one at or
                // before the current month.
                const adj = adjustments
                  .filter((a) => a.place_id === p.id && a.from_month <= setup.currentMonth)
                  .sort((a, b) => b.from_month.localeCompare(a.from_month))[0];
                return (
                  <li key={p.id} className="min-h-12">
                    <button
                      type="button"
                      className="flex min-h-12 w-full items-center justify-between gap-2 text-left active:bg-muted"
                      onClick={() => {
                        setStep("lives-where");
                        setNotice(null);
                        setError(null);
                        setNeedsReview([]);
                      }}
                    >
                      <span className="font-medium">{p.label}</span>
                      <span className="text-sm text-secondary-text">
                        {p.has_ac ? "AC" : "no AC"}
                        {adj
                          ? ` · ${
                              adj.amount_sen >= 0 ? "+" : "−"
                            }${rm(Math.abs(adj.amount_sen))} rent each`
                          : ""}
                        <span aria-hidden className="ml-2">›</span>
                      </span>
                    </button>
                    <p className="text-sm text-secondary-text">
                      {residents.length === 0
                        ? "Nobody here yet"
                        : residents.map((o) => nicknameOf(o.person_id)).join(", ")}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {people.filter((p) => !occupancies.some((o) => o.person_id === p.id && !o.to_month)).length > 0 && (
            <p className="mt-2 text-sm text-secondary-text">
              Not placed yet:{" "}
              {people
                .filter((p) => p.active && !occupancies.some((o) => o.person_id === p.id && !o.to_month))
                .map((p) => p.nickname)
                .join(", ")}
            </p>
          )}
        </section>
      )}

      {/* Step tabs: a finished house can jump to any step */}
      <nav className="mt-8 flex flex-wrap gap-2" aria-label="Setup steps">
        {STEPS.map((s, i) => (
          <button
            key={s.key}
            type="button"
            onClick={() => {
              setStep(s.key);
              setNotice(null);
              setError(null);
              setNeedsReview([]);
            }}
            aria-current={step === s.key}
            className={`min-h-12 rounded-md border px-3 text-base ${
              step === s.key
                ? "border-primary bg-primary font-medium text-primary-foreground"
                : "border-hairline bg-card text-ink active:bg-muted"
            }`}
          >
            {i + 1}. {s.label}
          </button>
        ))}
      </nav>

      {/* ---- Step 1: Rooms ---- */}
      {step === "rooms" && (
        <section className="rule-dotted mt-6 pt-6">
          <h2 className="text-lg font-semibold">Step 1: Rooms</h2>
          <p className="mt-1 text-sm text-secondary-text">{stepSentence.rooms}</p>
          <ul className="mt-4 space-y-2">
            {places.map((p) => (
              <li key={p.id} className="flex min-h-12 items-center justify-between gap-2">
                <span>
                  {p.label}
                  <span className="ml-2 text-sm text-secondary-text">{p.has_ac ? "with AC" : "no AC"}</span>
                </span>
                <Button variant="ghost" size="sm" onClick={() =>
                  act(() => api(`/api/places/${p.id}`, { method: "DELETE" }), "Room removed")
                }>
                  Remove
                </Button>
              </li>
            ))}
            {places.length === 0 && <li className="text-sm text-secondary-text">No rooms yet.</li>}
          </ul>
          <AddPlace onAdd={(label, hasAc) =>
            act(() => api("/api/places", { method: "POST", body: JSON.stringify({ label, hasAc }) }), "Room added")
          } />
          <StepNext next="people" setStep={setStep} disabled={places.length === 0} />
        </section>
      )}

      {/* ---- Step 2: People ---- */}
      {step === "people" && (
        <section className="rule-dotted mt-6 pt-6">
          <h2 className="text-lg font-semibold">Step 2: People</h2>
          <p className="mt-1 text-sm text-secondary-text">{stepSentence.people}</p>
          <ul className="mt-4 space-y-2">
            {people.map((p) => (
              <li key={p.id} className="flex min-h-12 items-center justify-between gap-2">
                <span>
                  {p.nickname}
                  {p.claimed && <span className="ml-2 text-sm text-secondary-text">on a phone</span>}
                  {!p.active && <span className="ml-2 text-sm text-secondary-text">inactive</span>}
                </span>
                <div className="flex gap-1">
                  {p.claimed && (
                    <Button variant="ghost" size="sm" onClick={() =>
                      act(() => api(`/api/claims/${p.id}`, { method: "DELETE" }), "Claim reset")
                    }>
                      Reset claim
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() =>
                    act(() => api(`/api/people/${p.id}`, { method: "DELETE" }), "Person removed")
                  }>
                    Remove
                  </Button>
                </div>
              </li>
            ))}
            {people.length === 0 && <li className="text-sm text-secondary-text">Nobody yet.</li>}
          </ul>
          <AddPerson onAdd={(nickname) =>
            act(() => api("/api/people", { method: "POST", body: JSON.stringify({ nickname }) }), "Person added")
          } />
          <StepNext next="lives-where" setStep={setStep} disabled={people.length === 0} />
        </section>
      )}

      {/* ---- Step 3: Who lives where ---- */}
      {step === "lives-where" && (
        <section className="rule-dotted mt-6 pt-6">
          <h2 className="text-lg font-semibold">Step 3: Who lives where</h2>
          <p className="mt-1 text-sm text-secondary-text">{stepSentence["lives-where"]}</p>
          {needsReviewNotice("lives-where")}
          <ul className="mt-4 space-y-2">
            {occupancies.map((o) => (
              <li key={o.id} className="flex min-h-12 items-center justify-between gap-2">
                <span>
                  {nicknameOf(o.person_id)} in {placeOf(o.place_id)}
                  <span className="ml-2 text-sm text-secondary-text">
                    from {monthLabel(o.from_month)}
                    {o.to_month ? ` to ${monthLabel(o.to_month)}` : ""}
                  </span>
                </span>
                {!o.to_month && (
                  <Button variant="ghost" size="sm" onClick={() =>
                    act(() => api(`/api/occupancies/${o.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ toMonth: monthNow() }),
                    }), "Move-out recorded")
                  }>
                    Move out
                  </Button>
                )}
              </li>
            ))}
            {occupancies.length === 0 && <li className="text-sm text-secondary-text">Nobody placed yet.</li>}
          </ul>
          {places.length > 0 && people.length > 0 && (
            <AddOccupancy
              places={places}
              people={people}
              onAdd={(personId, placeId, fromMonth) =>
                act(() => api("/api/occupancies", {
                  method: "POST",
                  body: JSON.stringify({ personId, placeId, fromMonth }),
                }), "Person placed")
              }
            />
          )}
          <StepNext next="differences" setStep={setStep} />
        </section>
      )}

      {/* ---- Step 4: Room differences and fees (optional) ---- */}
      {step === "differences" && (
        <section className="rule-dotted mt-6 pt-6">
          <h2 className="text-lg font-semibold">Step 4: Room differences and fees (optional)</h2>
          <p className="mt-1 text-sm text-secondary-text">{stepSentence.differences}</p>
          {needsReviewNotice("differences")}

          <div className="mt-3">
            <Button
              variant="outline"
              className="h-12 w-full text-base"
              onClick={() => router.push("/house")}
            >
              Skip: split rent equally
            </Button>
          </div>

          {/* One-line examples */}
          <div className="mt-3 rounded-md border border-hairline bg-card p-3 text-sm text-secondary-text">
            <p>Master +20: each person in Master pays RM20 more; the total rent stays the same.</p>
            <p className="mt-1">Parking RM20 a month for one person.</p>
          </div>

          <h3 className="mt-6 text-base font-semibold">Room differences</h3>
          <p className="mt-1 text-sm text-secondary-text">
            Ringgit per person, added to or taken off the equal share.
          </p>
          <ul className="mt-4 space-y-2">
            {adjustments.map((a) => (
              <li key={a.id} className="flex min-h-12 items-center justify-between gap-2">
                <span>
                  {placeOf(a.place_id)} <span className="tnum">{rm(a.amount_sen)}</span>
                  <span className="ml-2 text-sm text-secondary-text">from {monthLabel(a.from_month)}</span>
                </span>
                <Button variant="ghost" size="sm" onClick={() =>
                  act(() => api(`/api/adjustments/${a.id}`, { method: "DELETE" }), "Difference removed")
                }>
                  Remove
                </Button>
              </li>
            ))}
            {adjustments.length === 0 && <li className="text-sm text-secondary-text">No room differences.</li>}
          </ul>
          {places.length > 0 && (
            <AddAdjustment
              places={places}
              onAdd={(placeId, amountSen, fromMonth) =>
                act(() => api("/api/adjustments", {
                  method: "POST",
                  body: JSON.stringify({ placeId, amountSen, fromMonth }),
                }), "Difference set")
              }
            />
          )}

          <h3 className="mt-6 text-base font-semibold">Fees</h3>
          <p className="mt-1 text-sm text-secondary-text">
            Temporary amounts for one person, kept separate from shares.
          </p>
          <ul className="mt-4 space-y-2">
            {fees.map((f) => (
              <li key={f.id} className="flex min-h-12 items-center justify-between gap-2">
                <span>
                  {nicknameOf(f.person_id)}: {f.label} <span className="tnum">{rm(f.amount_sen)}</span>
                  <span className="ml-2 text-sm text-secondary-text">from {monthLabel(f.from_month)}</span>
                </span>
                <Button variant="ghost" size="sm" onClick={() =>
                  act(() => api(`/api/fees/${f.id}`, { method: "DELETE" }), "Fee removed")
                }>
                  Remove
                </Button>
              </li>
            ))}
            {fees.length === 0 && <li className="text-sm text-secondary-text">No fees.</li>}
          </ul>
          {people.length > 0 && (
            <AddFee
              people={people}
              onAdd={(personId, label, amountSen, fromMonth) =>
                act(() => api("/api/fees", {
                  method: "POST",
                  body: JSON.stringify({ personId, label, amountSen, fromMonth }),
                }), "Fee added")
              }
            />
          )}

          {/* Live rent preview, computed by src/engine only */}
          <RentPreview
            places={places}
            occupancies={occupancies}
            adjustments={adjustments}
            currentMonth={setup.currentMonth}
            defaultRentSen={setup.rentAmountSen}
            houseRounding={house.rounding === "up5" ? "up5" : "exact"}
          />

          <div className="mt-6">
            <Button
              size="lg"
              className="h-12 w-full text-base"
              onClick={() => router.push("/house")}
            >
              Done
            </Button>
          </div>
        </section>
      )}

      {/* Rounding */}
      <section className="rule-dotted mt-8 pt-6">
        <h2 className="text-lg font-semibold">Rounding</h2>
        <RadioGroup
          value={house.rounding}
          onValueChange={(value) =>
            act(() => api("/api/house", { method: "PATCH", body: JSON.stringify({ rounding: value }) }), "Rounding saved")
          }
          className="mt-4 gap-3"
        >
          <div className="flex min-h-12 items-center gap-3">
            <RadioGroupItem value="exact" id="rounding-exact" />
            <Label htmlFor="rounding-exact" className="font-normal">
              Exact sen, shares always total the bill
            </Label>
          </div>
          <div className="flex min-h-12 items-center gap-3">
            <RadioGroupItem value="up5" id="rounding-up5" />
            <Label htmlFor="rounding-up5" className="font-normal">
              Round up to the next 5 sen, surplus shown
            </Label>
          </div>
        </RadioGroup>
      </section>

      {/* Delete house */}
      <section className="mt-12">
        <Button
          variant="destructive"
          size="lg"
          className="h-12 w-full text-base"
          onClick={() => setConfirmDelete(true)}
        >
          Delete this house
        </Button>
        <p className="mt-2 text-sm text-secondary-text">
          Removes the house and all its data. This cannot be undone.
        </p>
      </section>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this house?</DialogTitle>
            <DialogDescription>
              Every place, person, bill and share goes with it. There is no
              way back.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Keep the house
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                const result = await api("/api/house", { method: "DELETE" });
                if (result.ok) {
                  router.push("/");
                } else {
                  setError(result.message ?? "Could not delete the house");
                  setConfirmDelete(false);
                }
              }}
            >
              Delete house
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

// The first step that still needs something. Null when the guided part
// is complete: start on the optional step so it can be skipped in view.
function nextStep(setup: Setup): StepKey {
  if (setup.places.length === 0) return "rooms";
  if (setup.people.length === 0) return "people";
  if (setup.occupancies.length === 0) return "lives-where";
  return "differences";
}

// The Next button at the foot of a step.
function StepNext({
  next,
  setStep,
  disabled,
}: {
  next: StepKey;
  setStep: (s: StepKey) => void;
  disabled?: boolean;
}) {
  const nextLabel = STEPS.find((s) => s.key === next)?.label ?? "Next";
  return (
    <div className="mt-4">
      <Button
        size="lg"
        className="h-12 w-full text-base"
        disabled={disabled}
        onClick={() => setStep(next)}
      >
        {disabled ? "Add something first" : `Next: ${nextLabel}`}
      </Button>
    </div>
  );
}

// Live rent preview (step 4). The manager types a rent amount and sees
// each room's per-person rent, computed by src/engine's splitBill with
// the "adjusted" method — the same function that computes real rent
// bills. No other maths.
function RentPreview({
  places,
  occupancies,
  adjustments,
  currentMonth,
  defaultRentSen,
  houseRounding,
}: {
  places: Place[];
  occupancies: Occupancy[];
  adjustments: Adjustment[];
  currentMonth: string;
  defaultRentSen: number | null;
  houseRounding: "exact" | "up5";
}) {
  const [rentText, setRentText] = useState(() =>
    defaultRentSen !== null ? (defaultRentSen / 100).toString() : ""
  );
  const [month, setMonth] = useState(currentMonth);

  const rentSen = parseRM(rentText);

  // The latest adjustment at or before the month, per place: the same
  // rule buildEngineConfig applies to rent bills.
  const adjustmentSen = useMemo(() => {
    const map: Record<string, number> = {};
    for (const place of places) {
      const adj = adjustments
        .filter((a) => a.place_id === place.id && a.from_month <= month)
        .sort((a, b) => b.from_month.localeCompare(a.from_month))[0];
      map[place.id] = adj ? adj.amount_sen : 0;
    }
    return map;
  }, [places, adjustments, month]);

  const result = useMemo(() => {
    if (rentSen === null || rentSen <= 0 || occupancies.length === 0) return null;
    const members: Member[] = occupancies
      .filter((o) => o.from_month <= month && (o.to_month === null || o.to_month >= month))
      .map((o) => ({ personId: o.person_id, placeId: o.place_id }));
    if (members.length === 0) return null;
    const enginePeople: EnginePerson[] = members.map((m, i) => ({ id: m.personId, sort: i }));
    const enginePlaces: EnginePlace[] = places.map((p, i) => ({ id: p.id, hasAc: p.has_ac, sort: i }));
    const bill: Bill = {
      amountSen: rentSen,
      type: "rent",
      method: "adjusted",
      config: { adjustments: adjustmentSen },
      members,
    };
    return splitBill({ bill, members, places: enginePlaces, people: enginePeople, rounding: houseRounding });
  }, [rentSen, occupancies, places, adjustmentSen, houseRounding, month, currentMonth]);

  const placeOf = (id: string) => places.find((p) => p.id === id)?.label ?? "?";

  // Group shares by room, in the room order of the place table.
  function roomRows(shares: Array<{ personId: string; amountSen: number }>) {
    const byPlace = new Map<string, { placeId: string; people: number; perPersonSen: number }>();
    for (const share of shares) {
      const occ = occupancies.find(
        (o) =>
          o.person_id === share.personId &&
          o.from_month <= month &&
          (o.to_month === null || o.to_month >= month)
      );
      if (!occ) continue;
      const row = byPlace.get(occ.place_id);
      if (row) row.people += 1;
      else byPlace.set(occ.place_id, { placeId: occ.place_id, people: 1, perPersonSen: share.amountSen });
    }
    return places
      .filter((p) => byPlace.has(p.id))
      .map((p) => byPlace.get(p.id)!)
      .sort((a, b) => places.findIndex((p) => p.id === a.placeId) - places.findIndex((p) => p.id === b.placeId));
  }

  return (
    <div className="rule-dotted mt-8 pt-6">
      <h3 className="text-base font-semibold">Rent preview</h3>
      <p className="mt-1 text-sm text-secondary-text">
        Type a rent to see each room&apos;s share per person before you add
        the rent bill.
      </p>
      <div className="mt-3 grid gap-2">
        <Field>
          <FieldLabel htmlFor="preview-rent">Rent (RM)</FieldLabel>
          <Input
            id="preview-rent"
            inputMode="decimal"
            value={rentText}
            onChange={(e) => setRentText(e.target.value)}
            placeholder={defaultRentSen !== null ? rm(defaultRentSen) : "e.g. 1300"}
          />
        </Field>
        <MonthSelect aria-label="Preview month" value={month} onValueChange={setMonth} />
      </div>

      {result && result.ok && (
        <>
          <ul className="mt-4 space-y-2">
            {roomRows(result.shares).map((row) => (
              <li key={row.placeId} className="flex min-h-12 items-baseline justify-between gap-2">
                <span className="font-medium">
                  {placeOf(row.placeId)}
                  <span className="ml-2 text-sm text-secondary-text">
                    {row.people} {row.people === 1 ? "person" : "people"}
                  </span>
                </span>
                <span className="tnum">{rm(row.perPersonSen)} each</span>
              </li>
            ))}
          </ul>
          {result.surplusSen !== undefined && result.surplusSen > 0 && (
            <p className="mt-2 text-sm text-secondary-text">
              Rounding surplus: <span className="tnum">{rm(result.surplusSen)}</span> over the rent.
            </p>
          )}
        </>
      )}
      {result && !result.ok && (
        <p role="alert" className="mt-3 text-sm text-error">
          {result.error.message}
        </p>
      )}
      {!result && rentText.trim() !== "" && rentSen === null && (
        <p className="mt-3 text-sm text-error">Enter ringgit, like 1300 or 1299.90</p>
      )}
      {!result && rentSen === null && rentText.trim() === "" && (
        <p className="mt-3 text-sm text-secondary-text">
          No rent typed yet. With no room differences, rent splits equally.
        </p>
      )}
    </div>
  );
}

// ---- Small add forms ----

function AddPlace({ onAdd }: { onAdd: (label: string, hasAc: boolean) => void }) {
  const [label, setLabel] = useState("");
  const [hasAc, setHasAc] = useState(false);
  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!label.trim()) return;
        onAdd(label.trim(), hasAc);
        setLabel("");
        setHasAc(false);
      }}
    >
      <Field>
        <FieldLabel htmlFor="new-place">Add a room</FieldLabel>
        <div className="flex gap-2">
          <Input id="new-place" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="e.g. Master bedroom" />
          <Button type="submit">Add</Button>
        </div>
        <div className="flex min-h-12 items-center gap-2">
          <Checkbox id="new-place-ac" checked={hasAc} onCheckedChange={(v) => setHasAc(v === true)} />
          <Label htmlFor="new-place-ac" className="font-normal">This room has air conditioning</Label>
        </div>
      </Field>
    </form>
  );
}

function AddPerson({ onAdd }: { onAdd: (nickname: string) => void }) {
  const [nickname, setNickname] = useState("");
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!nickname.trim()) return;
        onAdd(nickname.trim());
        setNickname("");
      }}
    >
      <Field>
        <FieldLabel htmlFor="new-person">Add a person</FieldLabel>
        <div className="flex gap-2">
          <Input id="new-person" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={30} placeholder="A nickname" />
          <Button type="submit">Add</Button>
        </div>
      </Field>
    </form>
  );
}

function AddOccupancy({
  places,
  people,
  onAdd,
}: {
  places: Place[];
  people: Person[];
  onAdd: (personId: string, placeId: string, fromMonth: string) => void;
}) {
  const [personId, setPersonId] = useState("");
  const [placeId, setPlaceId] = useState("");
  const [fromMonth, setFromMonth] = useState(monthNow());
  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!personId || !placeId) return;
        onAdd(personId, placeId, fromMonth);
        setPersonId("");
        setPlaceId("");
      }}
    >
      <Field>
        <FieldLabel htmlFor="occ-person">Place a person</FieldLabel>
        <div className="grid gap-2">
          <select
            id="occ-person"
            value={personId}
            onChange={(e) => setPersonId(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          >
            <option value="">Person</option>
            {people.filter((p) => p.active).map((p) => (
              <option key={p.id} value={p.id}>{p.nickname}</option>
            ))}
          </select>
          <select
            aria-label="Room"
            value={placeId}
            onChange={(e) => setPlaceId(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          >
            <option value="">Room</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
          <p className="text-sm text-secondary-text">Moved in (month)</p>
          <MonthSelect
            aria-label="Moved in (month)"
            value={fromMonth}
            onValueChange={setFromMonth}
          />
          <FieldDescription>
            Leave as this month if they already live here.
          </FieldDescription>
          <Button type="submit">Place</Button>
        </div>
      </Field>
    </form>
  );
}

function AddAdjustment({
  places,
  onAdd,
}: {
  places: Place[];
  onAdd: (placeId: string, amountSen: number, fromMonth: string) => void;
}) {
  const [placeId, setPlaceId] = useState("");
  const [amount, setAmount] = useState("");
  const [fromMonth, setFromMonth] = useState(monthNow());
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const sen = parseSignedRM(amount);
        if (!placeId || sen === null || sen === 0) {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        onAdd(placeId, sen, fromMonth);
        setPlaceId("");
        setAmount("");
      }}
    >
      <Field>
        <FieldLabel htmlFor="adj-place">Set a room difference</FieldLabel>
        <div className="grid gap-2">
          <select
            id="adj-place"
            value={placeId}
            onChange={(e) => setPlaceId(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          >
            <option value="">Room</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
          <Input
            aria-label="Amount in ringgit, negative allowed"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="e.g. 20 or -10"
          />
          {invalid && <p className="text-sm text-error">Enter ringgit, like 20 or -10.50</p>}
          <MonthSelect
            aria-label="From month"
            value={fromMonth}
            onValueChange={setFromMonth}
          />
          <Button type="submit">Save difference</Button>
        </div>
      </Field>
    </form>
  );
}

function AddFee({
  people,
  onAdd,
}: {
  people: Person[];
  onAdd: (personId: string, label: string, amountSen: number, fromMonth: string) => void;
}) {
  const [personId, setPersonId] = useState("");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [fromMonth, setFromMonth] = useState(monthNow());
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const sen = parseRM(amount);
        if (!personId || !label.trim() || sen === null || sen <= 0) {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        onAdd(personId, label.trim(), sen, fromMonth);
        setPersonId("");
        setLabel("");
        setAmount("");
      }}
    >
      <Field>
        <FieldLabel htmlFor="fee-person">Add a fee</FieldLabel>
        <div className="grid gap-2">
          <select
            id="fee-person"
            value={personId}
            onChange={(e) => setPersonId(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          >
            <option value="">Person</option>
            {people.filter((p) => p.active).map((p) => (
              <option key={p.id} value={p.id}>{p.nickname}</option>
            ))}
          </select>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="What is it for" />
          <Input
            aria-label="Amount in ringgit"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="e.g. 20"
          />
          {invalid && <p className="text-sm text-error">Enter a person, a label and ringgit</p>}
          <MonthSelect
            aria-label="From month"
            value={fromMonth}
            onValueChange={setFromMonth}
          />
          <Button type="submit">Add fee</Button>
        </div>
      </Field>
    </form>
  );
}
