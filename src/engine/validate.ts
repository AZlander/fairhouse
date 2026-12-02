// Validation from SYSTEM_DESIGN.md 5.4. Returns error objects, never throws.
// "Month is closed" is a service-layer rule: the engine is pure and has no
// month state, so that check does not belong here.
import type { Bill, EngineError, Member, Place } from "./types";

export type ValidationOk = { ok: true };
export type Validation = ValidationOk | { ok: false; error: EngineError };

function isPositiveWholeSen(amount: number): boolean {
  return Number.isInteger(amount) && amount > 0;
}

export function validateBill(
  bill: Bill,
  members: Member[],
  places: Place[]
): Validation {
  if (members.length === 0) {
    return {
      ok: false,
      error: { code: "NO_MEMBERS", message: "Choose at least one person" },
    };
  }

  if (!isPositiveWholeSen(bill.amountSen)) {
    return {
      ok: false,
      error: {
        code: "AMOUNT_INVALID",
        message: "Enter ringgit and sen (a positive amount)",
      },
    };
  }

  for (const m of members) {
    if (!places.some((p) => p.id === m.placeId)) {
      return {
        ok: false,
        error: {
          code: "UNKNOWN_PLACE",
          message: "Someone is not placed in a known place",
        },
      };
    }
  }

  switch (bill.method) {
    case "equal":
    case "record":
      return { ok: true };

    case "adjusted": {
      const { adjustments } = bill.config as { adjustments: Record<string, number> };
      for (const m of members) {
        const adj = adjustments[m.placeId] ?? 0;
        if (!Number.isInteger(adj)) {
          return {
            ok: false,
            error: {
              code: "AMOUNT_INVALID",
              message: "Rent adjustments must be whole sen",
            },
          };
        }
      }
      return { ok: true };
    }

    case "pools": {
      const { sharedBp, acBp, nonacBp } = bill.config as {
        sharedBp: number;
        acBp: number;
        nonacBp: number;
      };
      if (sharedBp + acBp + nonacBp !== 10000) {
        return {
          ok: false,
          error: { code: "PERCENT_TOTAL", message: "Percentages must total 100%" },
        };
      }
      const hasAc = members.some((m) =>
        places.find((p) => p.id === m.placeId)?.hasAc
      );
      const hasNonAc = members.some(
        (m) => !places.find((p) => p.id === m.placeId)?.hasAc
      );
      if (acBp !== 0 && !hasAc) {
        return {
          ok: false,
          error: { code: "EMPTY_AC_POOL", message: "Nobody is in the AC pool" },
        };
      }
      if (nonacBp !== 0 && !hasNonAc) {
        return {
          ok: false,
          error: {
            code: "EMPTY_NONAC_POOL",
            message: "Nobody is in the non-AC pool",
          },
        };
      }
      return { ok: true };
    }

    case "gap": {
      const { gapSen } = bill.config as { gapSen: number };
      if (!Number.isInteger(gapSen)) {
        return {
          ok: false,
          error: { code: "AMOUNT_INVALID", message: "The AC gap must be whole sen" },
        };
      }
      const hasAc = members.some((m) =>
        places.find((p) => p.id === m.placeId)?.hasAc
      );
      const hasNonAc = members.some(
        (m) => !places.find((p) => p.id === m.placeId)?.hasAc
      );
      if (!hasAc || !hasNonAc) {
        return {
          ok: false,
          error: {
            code: "GAP_NEEDS_BOTH",
            message: "Use Equal instead: someone must have AC and someone not",
          },
        };
      }
      return { ok: true };
    }

    case "percent": {
      const { percents } = bill.config as { percents: Record<string, number> };
      let total = 0;
      for (const m of members) {
        const bp = percents[m.personId];
        if (bp === undefined || !Number.isInteger(bp)) {
          return {
            ok: false,
            error: {
              code: "MISSING_PERCENT",
              message: "Every member needs a percentage",
            },
          };
        }
        total += bp;
      }
      if (total !== 10000) {
        return {
          ok: false,
          error: { code: "PERCENT_TOTAL", message: "Percentages must total 100%" },
        };
      }
      return { ok: true };
    }

    case "custom": {
      const { amounts } = bill.config as { amounts: Record<string, number> };
      let total = 0;
      for (const m of members) {
        const amount = amounts[m.personId];
        if (amount === undefined || !Number.isInteger(amount) || amount < 0) {
          return {
            ok: false,
            error: {
              code: "MISSING_AMOUNT",
              message: "Every member needs an amount in whole sen",
            },
          };
        }
        total += amount;
      }
      if (total !== bill.amountSen) {
        const diffSen = bill.amountSen - total;
        const sign = diffSen > 0 ? "short" : "over";
        return {
          ok: false,
          error: {
            code: "CUSTOM_TOTAL",
            message: `Amounts are RM ${(Math.abs(diffSen) / 100).toFixed(2)} ${sign}`,
          },
        };
      }
      return { ok: true };
    }
  }
}
