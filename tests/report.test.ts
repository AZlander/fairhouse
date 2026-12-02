// Acceptance test T9 from SYSTEM_DESIGN.md 5.7:
// month of T1 + T2 + T5 + T7 + T8 with a RM20 fee on C.
import { describe, expect, it } from "vitest";
import { buildReport } from "../src/engine/report";
import {
  electricityPools,
  equalBill,
  members,
  places,
  persons,
  rentBill,
} from "./fixtures";

const RM = (ringgit: number) => Math.round(ringgit * 100);

function t9Inputs(rounding: "exact" | "up5") {
  const bills = [
    rentBill(RM(1000), { master: RM(20), single: RM(-10) }), // T1
    electricityPools(RM(150), 4000, 3000, 3000), // T2
    equalBill(RM(63.01)), // T5
    { ...equalBill(RM(50), [members[0], members[1], members[4]]), type: "groceries" as const }, // T7
    { ...equalBill(RM(120)), type: "wifi" as const }, // T8
  ];
  const fees = [{ personId: "C", label: "New-tenant fee", amountSen: RM(20) }];
  const payments: Array<{ personId: string; amountSen: number }> = [];
  return { bills, fees, payments, rounding };
}

describe("T9: month report", () => {
  it("gives 301.78, 301.77, 277.60, 257.60, 264.26; total 1,403.01", () => {
    const report = buildReport(t9Inputs("exact"), {
      members,
      places,
      people: persons,
    });
    expect(report.ok).toBe(true);
    if (!report.ok) return;

    const due: Record<string, number> = {};
    for (const p of report.people) {
      due[p.personId] = p.dueSen;
    }
    expect(due).toEqual({
      A: RM(301.78),
      B: RM(301.77),
      C: RM(277.6),
      D: RM(257.6),
      E: RM(264.26),
    });

    // "total 1,403.01" in 5.7 is the sum of the five dues (shares + fees).
    expect(
      report.people.reduce((sum, p) => sum + p.dueSen, 0)
    ).toBe(RM(1403.01));
    expect(report.house.sharesTotalSen).toBe(RM(1383.01)); // bills only
    expect(report.house.feesTotalSen).toBe(RM(20));
  });
});
