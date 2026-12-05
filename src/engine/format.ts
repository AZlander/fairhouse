// English formatter for "Why do I pay this?" lines (SYSTEM_DESIGN.md 5.5).
// Lines are stored as structured data; this is the only place that turns
// them into English text. A BM formatter can be added later.
import type { Line } from "./types";

// placeId -> human label (from the place table); IDs are the fallback.
export type PlaceLabels = Record<string, string>;

function rm(sen: number): string {
  // "RM1,000.00": comma thousands, always 2 decimals.
  return `RM${(sen / 100).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

// Basis points as an exact percentage with up to 2 decimals and no
// trailing zeros: 4000 -> "40%", 1250 -> "12.5%", 3333 -> "33.33%".
// Truncates beyond 2 decimals (3334 -> "33.34%"); never rounds to a whole.
function bpPct(bp: number): string {
  const whole = Math.trunc(bp / 100);
  const frac = bp % 100;
  if (frac === 0) return `${whole}%`;
  // Two decimal digits, then trim trailing zeros: 50 -> "5", 5 -> "05" ->
  // "05" has no trailing zero, but 50 must become "5", so build, then trim.
  const digits = String(frac).padStart(2, "0").replace(/0$/, "");
  return `${whole}.${digits}%`;
}

export function formatLine(line: Line, labels?: PlaceLabels): string {
  switch (line.kind) {
    case "equal_split":
      return `Split ${rm(line.billSen)} between ${line.people} people: ${rm(line.shareSen)} each`;
    case "shared_pool":
      return `Shared ${bpPct(line.bp)}: ${rm(line.poolSen)} between ${line.people} people: ${rm(line.shareSen)}`;
    case "ac_pool":
      return `AC ${bpPct(line.bp)}: ${rm(line.poolSen)} between ${line.people} people: ${rm(line.shareSen)}`;
    case "nonac_pool":
      return `Non-AC ${bpPct(line.bp)}: ${rm(line.poolSen)} between ${line.people} people: ${rm(line.shareSen)}`;
    case "base_split": {
      // Newer lines carry the subtraction the base came from, so the
      // sentence can show it. Older stored lines have only
      // billSen/people/baseSen and keep the old wording. baseSen is the
      // floored base, so "split by n" may be a sen short; the leftover-sen
      // note covers that.
      if (
        line.deductionSen !== undefined &&
        line.deductionSen > 0 &&
        line.deductionEachSen !== undefined &&
        line.deductionPeople !== undefined
      ) {
        const who =
          line.deductionPeople === 1
            ? "that the 1 AC person pays extra"
            : `that the ${line.deductionPeople} AC people pay extra`;
        return `${rm(line.billSen)} bill, minus ${rm(line.deductionSen)} ${who} (${rm(line.deductionEachSen)} each) = ${rm(line.billSen - line.deductionSen)}, split by ${line.people} = ${rm(line.baseSen)} each`;
      }
      if (line.noun === "rent" && line.deductionSen !== undefined && line.deductionSen !== 0) {
        const sign = line.deductionSen < 0 ? "plus" : "minus";
        return `${rm(line.billSen)} rent, ${sign} ${rm(Math.abs(line.deductionSen))} of room differences = ${rm(line.billSen - line.deductionSen)}, split by ${line.people} = ${rm(line.baseSen)} each`;
      }
      return `Base ${rm(line.billSen)} split by ${line.people} people: ${rm(line.baseSen)}`;
    }
    case "rent_adjustment": {
      const name = labels?.[line.placeId] ?? line.placeId;
      return `${name}: ${line.adjustmentSen >= 0 ? "+" : "-"}${rm(Math.abs(line.adjustmentSen))}`;
    }
    case "ac_gap":
      return `+${rm(line.gapSen)} because your room has AC`;
    case "percent_share":
      return `${bpPct(line.bp)} of ${rm(line.billSen)}: ${rm(line.shareSen)}`;
    case "custom_amount":
      return `Custom amount: ${rm(line.amountSen)}`;
    case "rounding_note":
      if (line.note === "rounded_up_5") {
        return "Rounded up to the next 5 sen";
      }
      // Newer lines say what the extra sen is for, only to the person who
      // received one. Older stored lines keep the old sentence.
      return line.extraSen !== undefined
        ? `+RM${(line.extraSen / 100).toFixed(2)} so everyone's shares add up to exactly the bill`
        : "Leftover sen go to the largest remainders";
  }
}

export function formatLines(lines: Line[], labels?: PlaceLabels): string[] {
  return lines.map((line) => formatLine(line, labels));
}
