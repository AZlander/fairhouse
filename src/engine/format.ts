// English formatter for "Why do I pay this?" lines (SYSTEM_DESIGN.md 5.5).
// Lines are stored as structured data; this is the only place that turns
// them into English text. A BM formatter can be added later.
import type { Line } from "./types";

// placeId -> human label (from the place table); IDs are the fallback.
export type PlaceLabels = Record<string, string>;

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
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
    case "base_split":
      return `Base ${rm(line.billSen)} split by ${line.people} people: ${rm(line.baseSen)}`;
    case "rent_adjustment": {
      const name = labels?.[line.placeId] ?? line.placeId;
      return `${name} adjustment: ${line.adjustmentSen >= 0 ? "+" : "-"}${rm(Math.abs(line.adjustmentSen))}`;
    }
    case "ac_gap":
      return `AC adds ${rm(line.gapSen)}`;
    case "percent_share":
      return `${bpPct(line.bp)} of ${rm(line.billSen)}: ${rm(line.shareSen)}`;
    case "custom_amount":
      return `Custom amount: ${rm(line.amountSen)}`;
    case "rounding_note":
      return line.note === "rounded_up_5"
        ? "Rounded up to the next 5 sen"
        : "Leftover sen go to the largest remainders";
  }
}

export function formatLines(lines: Line[], labels?: PlaceLabels): string[] {
  return lines.map((line) => formatLine(line, labels));
}
