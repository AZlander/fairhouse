// demoMonths must compute month arithmetic from the 1st of the month, so
// the 29th-31st never skip or repeat a month, in Malaysia time (UTC+8).
import { describe, expect, it } from "vitest";
import { demoMonths } from "../../src/server/demo";

describe("demoMonths", () => {
  it("31 December (UTC): no skipped or repeated months across the year end", () => {
    // 2026-12-31 20:00 UTC = 2027-01-01 04:00 MYT -> open month is Jan.
    expect(demoMonths(new Date(Date.UTC(2026, 11, 31, 20, 0)))).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
    ]);
  });

  it("31 January: Dec, Nov, Jan are distinct and correct", () => {
    // 2027-01-31 12:00 UTC (midday MYT) -> open Jan, closed Dec, recorded Nov.
    expect(demoMonths(new Date(Date.UTC(2027, 0, 31, 12, 0)))).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
    ]);
  });

  it("1 March: Feb, Jan, Mar", () => {
    expect(demoMonths(new Date(Date.UTC(2027, 2, 1, 12, 0)))).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
  });

  it("30 March: Feb, Jan, Mar (no Feb repeat from day 30)", () => {
    expect(demoMonths(new Date(Date.UTC(2027, 2, 30, 12, 0)))).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
  });

  it("late UTC evening is already the next month in Malaysia", () => {
    // 2027-05-31 17:00 UTC = 2027-06-01 01:00 MYT -> open June.
    expect(demoMonths(new Date(Date.UTC(2027, 4, 31, 17, 0)))).toEqual([
      "2027-04",
      "2027-05",
      "2027-06",
    ]);
  });
});
