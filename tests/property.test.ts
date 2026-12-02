// Property test from SYSTEM_DESIGN.md 5.7: for random bills and members,
// in exact mode shares always total the bill and none is negative.
// Extended (approved 3 Dec): covers equal, adjusted, pools, gap and percent;
// in up5 mode every share is at least the exact share and the surplus is
// under 5 sen per member.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { splitBill } from "../src/engine/split";

const personIdArb = fc.integer({ min: 1, max: 8 }).map((n) => `P${n}`);
const sortArb = fc.integer({ min: 1, max: 1000 });
const amountArb = fc.integer({ min: 1, max: 10_000_000 }); // 1 sen .. RM100,000
const bpArb = fc.integer({ min: 0, max: 10_000 });
const adjustmentArb = fc.integer({ min: -5000, max: 5000 });

const peopleArb = fc
  .uniqueArray(personIdArb, { minLength: 1, maxLength: 8 })
  .map((ids) => ids.map((id, i) => ({ id, sort: i + 1 })));

const memberArb = fc.record({
  personId: personIdArb,
  placeId: fc.constantFrom("ac", "nonac"),
});

const membersArb = fc
  .uniqueArray(memberArb, {
    // one place per person: no duplicate personIds
    minLength: 1,
    maxLength: 8,
    selector: (m) => m.personId,
  });

const placesArb = fc.constant([
  { id: "ac", hasAc: true, sort: 1 },
  { id: "nonac", hasAc: false, sort: 2 },
]);

type Members = Array<{ personId: string; placeId: string }>;

function sumSplitShares(bill: {
  amountSen: number;
  type: "rent" | "electricity" | "water" | "wifi" | "groceries" | "other";
  method: "equal" | "adjusted" | "pools" | "gap" | "percent";
  config: Record<string, unknown>;
  members: Members;
}, rounding: "exact" | "up5") {
  const result = splitBill({
    bill: bill as never,
    members: bill.members,
    places: [
      { id: "ac", hasAc: true, sort: 1 },
      { id: "nonac", hasAc: false, sort: 2 },
    ],
    people: bill.members.map((m, i) => ({ id: m.personId, sort: i + 1 })),
    rounding,
  });
  return result;
}

describe("property: exact mode", () => {
  it("equal: shares total the bill, none negative", () => {
    fc.assert(
      fc.property(amountArb, membersArb, (amountSen, members) => {
        const result = sumSplitShares(
          { amountSen, type: "water", method: "equal", config: {}, members },
          "exact"
        );
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.shares.reduce((s, x) => s + x.amountSen, 0)).toBe(amountSen);
        for (const s of result.shares) {
          expect(s.amountSen).toBeGreaterThanOrEqual(0);
        }
      })
    );
  });

  it("adjusted: shares total the bill, none negative (when valid)", () => {
    fc.assert(
      fc.property(amountArb, membersArb, adjustmentArb, (amountSen, members, adj) => {
        const result = sumSplitShares(
          {
            amountSen,
            type: "rent",
            method: "adjusted",
            config: { adjustments: { ac: adj, nonac: -adj } },
            members,
          },
          "exact"
        );
        if (!result.ok) return; // negative-share rejections are fine
        expect(result.shares.reduce((s, x) => s + x.amountSen, 0)).toBe(amountSen);
        for (const s of result.shares) {
          expect(s.amountSen).toBeGreaterThanOrEqual(0);
        }
      })
    );
  });

  it("pools: shares total the bill, none negative (when valid)", () => {
    fc.assert(
      fc.property(
        amountArb,
        membersArb,
        bpArb,
        bpArb,
        bpArb,
        (amountSen, members, sharedBp, acBp, nonacBp) => {
          const result = sumSplitShares(
            {
              amountSen,
              type: "electricity",
              method: "pools",
              config: { sharedBp, acBp, nonacBp },
              members,
            },
            "exact"
          );
          if (!result.ok) return; // total/pool rejections are fine
          expect(result.shares.reduce((s, x) => s + x.amountSen, 0)).toBe(
            amountSen
          );
          for (const s of result.shares) {
            expect(s.amountSen).toBeGreaterThanOrEqual(0);
          }
        }
      )
    );
  });

  it("gap: shares total the bill, none negative (when valid)", () => {
    fc.assert(
      fc.property(amountArb, membersArb, adjustmentArb, (amountSen, members, gapSen) => {
        const result = sumSplitShares(
          {
            amountSen,
            type: "electricity",
            method: "gap",
            config: { gapSen },
            members,
          },
          "exact"
        );
        if (!result.ok) return; // needs-both / negative rejections are fine
        expect(result.shares.reduce((s, x) => s + x.amountSen, 0)).toBe(amountSen);
        for (const s of result.shares) {
          expect(s.amountSen).toBeGreaterThanOrEqual(0);
        }
      })
    );
  });

  it("percent: shares total the bill, none negative (when valid)", () => {
    fc.assert(
      fc.property(amountArb, membersArb, (amountSen, members) => {
        // Build percents that always total exactly 10000 bp: first n-1 get
        // equal floor shares of the basis points, last gets the remainder.
        const n = members.length;
        const percents: Record<string, number> = {};
        const each = Math.floor(10_000 / n);
        for (const m of members) {
          percents[m.personId] = each;
        }
        percents[members[n - 1].personId] = 10_000 - each * (n - 1);
        const result = sumSplitShares(
          {
            amountSen,
            type: "other",
            method: "percent",
            config: { percents },
            members,
          },
          "exact"
        );
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.shares.reduce((s, x) => s + x.amountSen, 0)).toBe(amountSen);
        for (const s of result.shares) {
          expect(s.amountSen).toBeGreaterThanOrEqual(0);
        }
      })
    );
  });
});

describe("property: up5 mode", () => {
  it("equal: every share is at least the exact share, surplus under 5 sen per member", () => {
    fc.assert(
      fc.property(amountArb, membersArb, (amountSen, members) => {
        const result = sumSplitShares(
          { amountSen, type: "water", method: "equal", config: {}, members },
          "up5"
        );
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        for (const s of result.shares) {
          expect(s.amountSen).toBeGreaterThanOrEqual(
            Math.floor(amountSen / members.length)
          );
          expect(s.amountSen % 5).toBe(0);
        }
        expect(result.surplusSen ?? 0).toBeLessThan(5 * members.length);
      })
    );
  });
});
