// Invented demo house from SYSTEM_DESIGN.md 5.7:
// five people A-E; Master (AC): A, B; Regular: C, D; Single: E.
import type {
  Bill,
  Member,
  Place,
  Person,
} from "../src/engine/types";

export const persons: Person[] = [
  { id: "A", sort: 1 },
  { id: "B", sort: 2 },
  { id: "C", sort: 3 },
  { id: "D", sort: 4 },
  { id: "E", sort: 5 },
];

export const places: Place[] = [
  { id: "master", hasAc: true, sort: 1 },
  { id: "regular", hasAc: false, sort: 2 },
  { id: "single", hasAc: false, sort: 3 },
];

export const members: Member[] = [
  { personId: "A", placeId: "master" },
  { personId: "B", placeId: "master" },
  { personId: "C", placeId: "regular" },
  { personId: "D", placeId: "regular" },
  { personId: "E", placeId: "single" },
];

export function sharesByPerson(result: { shares: Array<{ personId: string; amountSen: number }> }): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of result.shares) {
    out[s.personId] = s.amountSen;
  }
  return out;
}

export const rentBill = (amountSen: number, adjustments: Record<string, number>): Bill => ({
  amountSen,
  type: "rent",
  method: "adjusted",
  config: { adjustments },
  members,
});

export const electricityPools = (amountSen: number, sharedBp: number, acBp: number, nonacBp: number): Bill => ({
  amountSen,
  type: "electricity",
  method: "pools",
  config: { sharedBp, acBp, nonacBp },
  members,
});

export const electricityGap = (amountSen: number, gapSen: number): Bill => ({
  amountSen,
  type: "electricity",
  method: "gap",
  config: { gapSen },
  members,
});

export const equalBill = (amountSen: number, billMembers: Member[] = members): Bill => ({
  amountSen,
  type: "water" as const,
  method: "equal",
  config: {},
  members: billMembers,
});
