"use client";

// Settings (section 7): places, people, who lives where, rent adjustments,
// fees, rounding, delete house. Manager only.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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
};

const monthNow = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

function rm(sen: number): string {
  const sign = sen < 0 ? "-" : "";
  return `${sign}RM${(Math.abs(sen) / 100).toFixed(2)}`;
}

// RM input -> sen; null when empty or invalid.
function parseRM(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

async function api(path: string, init: RequestInit): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, message: data.message };
}

export default function SettingsPage() {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(fn: () => Promise<{ ok: boolean; message?: string }>, okNotice: string) {
    setError(null);
    setNotice(null);
    const result = await fn();
    if (!result.ok) {
      setError(result.message ?? "That did not work");
      return;
    }
    setNotice(okNotice);
    await load();
  }

  if (!setup) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-4 text-secondary-text">Loading...</p>
      </main>
    );
  }

  const { places, people, occupancies, adjustments, fees, house } = setup;
  const nicknameOf = (id: string) => people.find((p) => p.id === id)?.nickname ?? "?";
  const placeOf = (id: string) => places.find((p) => p.id === id)?.label ?? "?";

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-16 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>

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

      {/* Places */}
      <section className="rule-dotted mt-8 pt-6">
        <h2 className="text-lg font-semibold">Places</h2>
        <p className="mt-1 text-sm text-secondary-text">
          A living room with beds counts as a place too.
        </p>
        <ul className="mt-4 space-y-2">
          {places.map((p) => (
            <li key={p.id} className="flex min-h-12 items-center justify-between gap-2">
              <span>
                {p.label}
                <span className="ml-2 text-sm text-secondary-text">{p.has_ac ? "with AC" : "no AC"}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() =>
                act(() => api(`/api/places/${p.id}`, { method: "DELETE" }), "Place removed")
              }>
                Remove
              </Button>
            </li>
          ))}
          {places.length === 0 && <li className="text-sm text-secondary-text">No places yet.</li>}
        </ul>
        <AddPlace onAdd={(label, hasAc) =>
          act(() => api("/api/places", { method: "POST", body: JSON.stringify({ label, hasAc }) }), "Place added")
        } />
      </section>

      {/* People */}
      <section className="rule-dotted mt-8 pt-6">
        <h2 className="text-lg font-semibold">People</h2>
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
      </section>

      {/* Who lives where */}
      <section className="rule-dotted mt-8 pt-6">
        <h2 className="text-lg font-semibold">Who lives where</h2>
        <p className="mt-1 text-sm text-secondary-text">From which month. One place per person per month.</p>
        <ul className="mt-4 space-y-2">
          {occupancies.map((o) => (
            <li key={o.id} className="flex min-h-12 items-center justify-between gap-2">
              <span>
                {nicknameOf(o.person_id)} in {placeOf(o.place_id)}
                <span className="ml-2 text-sm text-secondary-text">
                  from {o.from_month}
                  {o.to_month ? ` to ${o.to_month}` : ""}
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
      </section>

      {/* Rent adjustments */}
      <section className="rule-dotted mt-8 pt-6">
        <h2 className="text-lg font-semibold">Rent adjustments</h2>
        <p className="mt-1 text-sm text-secondary-text">
          Ringgit per person, added to or taken off the equal share.
        </p>
        <ul className="mt-4 space-y-2">
          {adjustments.map((a) => (
            <li key={a.id} className="flex min-h-12 items-center justify-between gap-2">
              <span>
                {placeOf(a.place_id)} <span className="tnum">{rm(a.amount_sen)}</span>
                <span className="ml-2 text-sm text-secondary-text">from {a.from_month}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() =>
                act(() => api(`/api/adjustments/${a.id}`, { method: "DELETE" }), "Adjustment removed")
              }>
                Remove
              </Button>
            </li>
          ))}
          {adjustments.length === 0 && <li className="text-sm text-secondary-text">No adjustments.</li>}
        </ul>
        {places.length > 0 && (
          <AddAdjustment
            places={places}
            onAdd={(placeId, amountSen, fromMonth) =>
              act(() => api("/api/adjustments", {
                method: "POST",
                body: JSON.stringify({ placeId, amountSen, fromMonth }),
              }), "Adjustment set")
            }
          />
        )}
      </section>

      {/* Fees */}
      <section className="rule-dotted mt-8 pt-6">
        <h2 className="text-lg font-semibold">Fees</h2>
        <p className="mt-1 text-sm text-secondary-text">
          Temporary amounts for one person, kept separate from shares.
        </p>
        <ul className="mt-4 space-y-2">
          {fees.map((f) => (
            <li key={f.id} className="flex min-h-12 items-center justify-between gap-2">
              <span>
                {nicknameOf(f.person_id)}: {f.label} <span className="tnum">{rm(f.amount_sen)}</span>
                <span className="ml-2 text-sm text-secondary-text">from {f.from_month}</span>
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
      </section>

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
        <FieldLabel htmlFor="new-place">Add a place</FieldLabel>
        <div className="flex gap-2">
          <Input id="new-place" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="e.g. Master bedroom" />
          <Button type="submit">Add</Button>
        </div>
        <div className="flex min-h-12 items-center gap-2">
          <Checkbox id="new-place-ac" checked={hasAc} onCheckedChange={(v) => setHasAc(v === true)} />
          <Label htmlFor="new-place-ac" className="font-normal">This place has air conditioning</Label>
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
            aria-label="Place"
            value={placeId}
            onChange={(e) => setPlaceId(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          >
            <option value="">Place</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
          <input
            type="month"
            aria-label="From month"
            value={fromMonth}
            onChange={(e) => setFromMonth(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          />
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
        const sen = parseRM(amount);
        if (!placeId || sen === null) {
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
        <FieldLabel htmlFor="adj-place">Set an adjustment</FieldLabel>
        <div className="grid gap-2">
          <select
            id="adj-place"
            value={placeId}
            onChange={(e) => setPlaceId(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          >
            <option value="">Place</option>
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
          <input
            type="month"
            aria-label="From month"
            value={fromMonth}
            onChange={(e) => setFromMonth(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          />
          <Button type="submit">Save adjustment</Button>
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
          <input
            type="month"
            aria-label="From month"
            value={fromMonth}
            onChange={(e) => setFromMonth(e.target.value)}
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          />
          <Button type="submit">Add fee</Button>
        </div>
      </Field>
    </form>
  );
}
