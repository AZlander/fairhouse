// Rounding rules from SYSTEM_DESIGN.md 5.3.
import type { Frac } from "./fraction";
import { floor } from "./fraction";
import type { Person } from "./types";

// exact: floor every share, then give leftover sen to the largest
// remainders; ties by lower person sort, then ID. Shares total exactly B.
export function roundExact(
  shares: Array<{ personId: string; exact: Frac }>,
  people: Person[],
  billSen: number
): Array<{ personId: string; amountSen: number }> {
  const sortOf = (personId: string) =>
    people.find((p) => p.id === personId)?.sort ?? Number.MAX_SAFE_INTEGER;

  const floored = shares.map((s) => ({
    personId: s.personId,
    base: Number(floor(s.exact)),
    remainder: s.exact,
  }));

  let leftover = billSen - floored.reduce((sum, s) => sum + s.base, 0);

  // Largest remainder first; tie: lower person sort, then lower person ID.
  const order = [...floored].sort((a, b) => {
    // remainderCmp returns -1 when its first argument's remainder is larger,
    // which is exactly "sorts first" for the comparator.
    const remDiff = remainderCmp(a.remainder, b.remainder);
    if (remDiff !== 0) return remDiff;
    const sa = sortOf(a.personId);
    const sb = sortOf(b.personId);
    if (sa !== sb) return sa - sb;
    return a.personId < b.personId ? -1 : a.personId > b.personId ? 1 : 0;
  });

  // Non-negative exact shares leave each person short by less than 1 sen
  // after flooring, so leftover sen distribute one each down the order.
  for (const s of order) {
    if (leftover <= 0) break;
    s.base += 1;
    leftover -= 1;
  }

  return floored.map((s) => ({ personId: s.personId, amountSen: s.base }));
}

// Compare fractional parts after flooring; larger remainder sorts first.
function remainderCmp(a: Frac, b: Frac): number {
  const aRem = { num: a.num - floor(a) * a.den, den: a.den };
  const bRem = { num: b.num - floor(b) * b.den, den: b.den };
  const lhs = aRem.num * bRem.den;
  const rhs = bRem.num * aRem.den;
  return lhs > rhs ? -1 : lhs < rhs ? 1 : 0;
}

// up5: round each exact share up to the next multiple of 5 sen and return
// the surplus (collected minus bill). The exact shares are assumed to sum
// to the bill. custom ignores rounding (handled by the caller).
export function roundUp5(
  shares: Array<{ personId: string; exact: Frac }>,
  billSen: number
): { rounded: Array<{ personId: string; amountSen: number }>; surplusSen: number } {
  const rounded = shares.map((s) => {
    // ceil(exact / 5) * 5, exact arithmetic, correct for negatives too.
    const d = s.exact.den * 5n;
    let q = s.exact.num / d; // truncating division
    const r = s.exact.num % d;
    if (r > 0n) q += 1n;
    return { personId: s.personId, amountSen: Number(q * 5n) };
  });
  const total = rounded.reduce((sum, s) => sum + s.amountSen, 0);
  return { rounded, surplusSen: total - billSen };
}
