// English formatter for "Why do I pay this?" lines (SYSTEM_DESIGN.md 5.5).
// Lines are stored as structured data; this is the only place that turns
// them into English text. A BM formatter can be added later.
import type { Line } from "./types";

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

function bpPct(bp: number): string {
  return `${(bp / 100).toFixed(0)}%`;
}

export function formatLine(line: Line): string {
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
    case "rent_adjustment":
      return `${line.placeId} adjustment: ${line.adjustmentSen >= 0 ? "+" : "-"}${rm(Math.abs(line.adjustmentSen))}`;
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

export function formatLines(lines: Line[]): string[] {
  return lines.map(formatLine);
}
