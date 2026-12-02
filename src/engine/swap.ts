// Swap check prices from SYSTEM_DESIGN.md 5.6: the average per-person share
// of rent, electricity, water and wifi in each place, rounded down to the
// sen. Groceries and fees are left out.
import { splitBill } from "./split";
import type { SwapInput, SwapPrices } from "./types";

const PLACE_TYPES = new Set(["rent", "electricity", "water", "wifi"]);

export function computeSwapPrices(input: SwapInput): SwapPrices {
  const { bills, members, places, people, rounding } = input;

  // Sum each person's share over the place-typed bills.
  const shareByPerson = new Map<string, number>();
  for (const bill of bills) {
    if (!PLACE_TYPES.has(bill.type)) continue;
    const billMembers = bill.members.filter((m) =>
      members.some((x) => x.personId === m.personId)
    );
    if (billMembers.length === 0) continue;
    const result = splitBill({
      bill,
      members: billMembers,
      places,
      people,
      rounding,
    });
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    for (const share of result.shares) {
      shareByPerson.set(
        share.personId,
        (shareByPerson.get(share.personId) ?? 0) + share.amountSen
      );
    }
  }

  // Average per-person share per place, floored to the sen.
  const peopleInPlace = new Map<string, string[]>();
  for (const m of members) {
    const list = peopleInPlace.get(m.placeId) ?? [];
    list.push(m.personId);
    peopleInPlace.set(m.placeId, list);
  }

  const out: Array<{ placeId: string; priceSen: number }> = [];
  for (const place of places) {
    const peopleHere = peopleInPlace.get(place.id) ?? [];
    if (peopleHere.length === 0) continue;
    const total = peopleHere.reduce(
      (sum, personId) => sum + (shareByPerson.get(personId) ?? 0),
      0
    );
    out.push({
      placeId: place.id,
      priceSen: Math.floor(total / peopleHere.length),
    });
  }

  return { ok: true, places: out };
}
