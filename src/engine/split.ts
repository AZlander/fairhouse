// Split methods from SYSTEM_DESIGN.md 5.1-5.3, returning structured
// "Why do I pay this?" lines (5.5). Pure functions, exact arithmetic.
import { frac, add, mul, sub, floor } from "./fraction";
import type { Frac } from "./fraction";
import { roundExact, roundUp5 } from "./rounding";
import type {
  AdjustedConfig,
  Bill,
  CustomConfig,
  GapConfig,
  Line,
  Member,
  PercentConfig,
  Person,
  Place,
  PoolsConfig,
  Rounding,
  Share,
  SplitResult,
} from "./types";
import { validateBill } from "./validate";

export type SplitInput = {
  bill: Bill;
  members: Member[];
  places: Place[];
  people: Person[];
  rounding: Rounding;
};

export function splitBill(input: SplitInput): SplitResult {
  const { bill, members, places, people, rounding } = input;

  const validation = validateBill(bill, members, places);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  if (bill.method === "record") {
    // Recorded bills: no shares are calculated.
    return { ok: true, shares: [] };
  }

  const exact: Array<{ personId: string; exact: Frac; lines: Line[] }> = [];

  switch (bill.method) {
    case "equal": {
      const B = BigInt(bill.amountSen);
      const n = BigInt(members.length);
      const share = frac(B, n);
      const shareSen = toSen(share);
      for (const m of members) {
        exact.push({
          personId: m.personId,
          exact: share,
          lines: [
            {
              kind: "equal_split",
              billSen: bill.amountSen,
              people: members.length,
              shareSen,
            },
          ],
        });
      }
      break;
    }

    case "adjusted": {
      const { adjustments } = bill.config as AdjustedConfig;
      const B = BigInt(bill.amountSen);
      const n = BigInt(members.length);
      const adjOf = (m: Member) =>
        BigInt(adjustments[m.placeId] ?? 0);
      const adjSum = members.reduce(
        (sum, m) => sum + adjOf(m),
        0n
      );
      const base = frac(B - adjSum, n);
      const baseSen = toSen(base);
      for (const m of members) {
        const share = add(base, frac(adjOf(m)));
        const lines: Line[] = [
          {
            kind: "base_split",
            billSen: bill.amountSen,
            people: members.length,
            baseSen,
            noun: "rent",
            deductionSen: Number(adjSum),
          },
        ];
        const adj = adjustments[m.placeId] ?? 0;
        if (adj !== 0) {
          lines.push({
            kind: "rent_adjustment",
            placeId: m.placeId,
            adjustmentSen: adj,
          });
        }
        exact.push({ personId: m.personId, exact: share, lines });
      }
      break;
    }

    case "pools": {
      const { sharedBp, acBp, nonacBp } = bill.config as PoolsConfig;
      const B = BigInt(bill.amountSen);
      const n = BigInt(members.length);
      const acMembers = members.filter(
        (m) => places.find((p) => p.id === m.placeId)?.hasAc
      );
      const nonAcMembers = members.filter(
        (m) => !places.find((p) => p.id === m.placeId)?.hasAc
      );

      // Pool amounts: B * bp / 10000 exactly.
      const sharedPool = mul(frac(B), frac(BigInt(sharedBp), 10000n));
      const acPool = mul(frac(B), frac(BigInt(acBp), 10000n));
      const nonAcPool = mul(frac(B), frac(BigInt(nonacBp), 10000n));

      const sharedSen = toSen(sharedPool);
      const acPoolSen = toSen(acPool);
      const nonAcPoolSen = toSen(nonAcPool);

      for (const m of acMembers) {
        const share = add(
          div(sharedPool, n),
          acMembers.length > 0
            ? div(acPool, BigInt(acMembers.length))
            : frac(0n)
        );
        exact.push({
          personId: m.personId,
          exact: share,
          lines: [
            {
              kind: "shared_pool",
              bp: sharedBp,
              poolSen: sharedSen,
              people: members.length,
              shareSen: toSen(div(sharedPool, n)),
            },
            {
              kind: "ac_pool",
              bp: acBp,
              poolSen: acPoolSen,
              people: acMembers.length,
              shareSen: toSen(div(acPool, BigInt(acMembers.length))),
            },
          ],
        });
      }
      for (const m of nonAcMembers) {
        const share = add(
          div(sharedPool, n),
          nonAcMembers.length > 0
            ? div(nonAcPool, BigInt(nonAcMembers.length))
            : frac(0n)
        );
        exact.push({
          personId: m.personId,
          exact: share,
          lines: [
            {
              kind: "shared_pool",
              bp: sharedBp,
              poolSen: sharedSen,
              people: members.length,
              shareSen: toSen(div(sharedPool, n)),
            },
            {
              kind: "nonac_pool",
              bp: nonacBp,
              poolSen: nonAcPoolSen,
              people: nonAcMembers.length,
              shareSen: toSen(div(nonAcPool, BigInt(nonAcMembers.length))),
            },
          ],
        });
      }

      // AC gap in sen (AC share minus non-AC share), from exact fractions,
      // computed once after the switch; see computePoolsAcGap.
      break;
    }

    case "gap": {
      const { gapSen } = bill.config as GapConfig;
      const B = BigInt(bill.amountSen);
      const n = BigInt(members.length);
      const acMembers = members.filter(
        (m) => places.find((p) => p.id === m.placeId)?.hasAc
      );
      const a = BigInt(acMembers.length);
      const g = BigInt(gapSen);
      const base = frac(B - a * g, n);
      const baseSen = toSen(base);
      for (const m of members) {
        const isAc = places.find((p) => p.id === m.placeId)?.hasAc;
        const share = isAc ? add(base, frac(g)) : base;
        const lines: Line[] = [
          {
            kind: "base_split",
            billSen: bill.amountSen,
            people: members.length,
            baseSen,
            noun: "bill",
            deductionSen: Number(a * g),
            deductionPeople: Number(a),
            deductionEachSen: gapSen,
          },
        ];
        if (isAc && gapSen !== 0) {
          lines.push({ kind: "ac_gap", gapSen });
        }
        exact.push({ personId: m.personId, exact: share, lines });
      }
      break;
    }

    case "percent": {
      const { percents } = bill.config as PercentConfig;
      const B = BigInt(bill.amountSen);
      for (const m of members) {
        const share = mul(frac(B), frac(BigInt(percents[m.personId] ?? 0), 10000n));
        exact.push({
          personId: m.personId,
          exact: share,
          lines: [
            {
              kind: "percent_share",
              bp: percents[m.personId] ?? 0,
              billSen: bill.amountSen,
              shareSen: toSen(share),
            },
          ],
        });
      }
      break;
    }

    case "custom": {
      const { amounts } = bill.config as CustomConfig;
      for (const m of members) {
        const amount = amounts[m.personId] ?? 0;
        exact.push({
          personId: m.personId,
          exact: frac(BigInt(amount)),
          lines: [{ kind: "custom_amount", amountSen: amount }],
        });
      }
      // custom ignores rounding; amounts are already whole sen.
      const shares: Share[] = exact.map((s) => ({
        personId: s.personId,
        amountSen: Number(amounts[s.personId] ?? 0),
        lines: s.lines,
      }));
      return { ok: true, shares };
    }
  }

  // Negative shares are rejected after exact computation (5.4).
  for (const s of exact) {
    if (s.exact.num < 0n) {
      return {
        ok: false,
        error: {
          code: "NEGATIVE_SHARE",
          message: "This makes someone's share negative",
        },
      };
    }
  }

  // Round, then attach the rounding note.
  let rounded: Array<{ personId: string; amountSen: number }>;
  let surplusSen: number | undefined;
  if (rounding === "up5") {
    const up = roundUp5(
      exact.map((s) => ({ personId: s.personId, exact: s.exact })),
      bill.amountSen
    );
    rounded = up.rounded;
    surplusSen = up.surplusSen;
  } else {
    rounded = roundExact(
      exact.map((s) => ({ personId: s.personId, exact: s.exact })),
      people,
      bill.amountSen
    );
  }

  const amountOf = (personId: string) =>
    rounded.find((r) => r.personId === personId)?.amountSen ?? 0;

  const shares: Share[] = exact.map((s) => {
    const amountSen = amountOf(s.personId);
    const lines = [...s.lines];
    if (rounding === "up5") {
      lines.push({ kind: "rounding_note", note: "rounded_up_5" });
    } else {
      // Leftover sen (exact mode): only the people who actually received
      // an extra sen see a line. Floored share vs rounded amount says who.
      const extraSen = amountSen - Number(floor(s.exact));
      if (extraSen > 0) {
        lines.push({ kind: "rounding_note", note: "leftover_sen", extraSen });
      }
    }
    return { personId: s.personId, amountSen, lines };
  });

  const result: SplitResult =
    rounding === "up5"
      ? { ok: true, shares, surplusSen }
      : { ok: true, shares };

  // Attach the pools AC gap if both pools have people.
  if (bill.method === "pools") {
    const withGap = computePoolsAcGap(input);
    if (withGap !== undefined) {
      (result as { acGapSen?: number }).acGapSen = withGap;
    }
  }

  return result;
}

function div(a: Frac, by: bigint): Frac {
  return frac(a.num, a.den * by);
}

function toSen(f: Frac): number {
  // Floor to whole sen for display in lines; exact values stay fractions.
  const q = f.num / f.den;
  const r = f.num % f.den;
  return Number(r < 0n ? q - 1n : q);
}

// AC gap for pools: exact AC share minus exact non-AC share, in sen.
function computePoolsAcGap(input: SplitInput): number | undefined {
  const { bill, members, places } = input;
  if (bill.method !== "pools") return undefined;
  const { sharedBp, acBp, nonacBp } = bill.config as PoolsConfig;
  const B = BigInt(bill.amountSen);
  const n = BigInt(members.length);
  const acMembers = members.filter(
    (m) => places.find((p) => p.id === m.placeId)?.hasAc
  );
  const nonAcMembers = members.filter(
    (m) => !places.find((p) => p.id === m.placeId)?.hasAc
  );
  if (acMembers.length === 0 || nonAcMembers.length === 0) return undefined;
  const acPool = mul(frac(B), frac(BigInt(acBp), 10000n));
  const nonAcPool = mul(frac(B), frac(BigInt(nonacBp), 10000n));
  const acShare = div(acPool, BigInt(acMembers.length));
  const nonAcShare = div(nonAcPool, BigInt(nonAcMembers.length));
  const gap = sub(acShare, nonAcShare);
  return Number(gap.num) / Number(gap.den);
}
