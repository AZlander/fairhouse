// Formatter tests: place labels on rent adjustments, and percentage
// formatting with up to 2 decimals and no trailing zeros.
import { describe, expect, it } from "vitest";
import { formatLine, formatLines } from "../src/engine/format";

const RM = (ringgit: number) => Math.round(ringgit * 100);

describe("rent adjustment lines", () => {
  it("shows the place's label, not its ID, when labels are passed", () => {
    const line = formatLine(
      { kind: "rent_adjustment", placeId: "master", adjustmentSen: RM(20) },
      { master: "Master bedroom", single: "Single room" }
    );
    expect(line).toBe("Master bedroom adjustment: +RM20.00");
  });

  it("falls back to the place ID when no label is given", () => {
    const line = formatLine({
      kind: "rent_adjustment",
      placeId: "single",
      adjustmentSen: RM(-10),
    });
    expect(line).toBe("single adjustment: -RM10.00");
  });

  it("formatLines passes labels through to every line", () => {
    const lines = formatLines(
      [
        { kind: "rent_adjustment", placeId: "master", adjustmentSen: RM(20) },
        { kind: "rent_adjustment", placeId: "master", adjustmentSen: RM(20) },
      ],
      { master: "Master bedroom" }
    );
    expect(lines[0]).toBe("Master bedroom adjustment: +RM20.00");
    expect(lines[1]).toBe(lines[0]);
  });
});

describe("percentage formatting", () => {
  it("shows whole percentages without decimals (4000 bp -> 40%)", () => {
    const line = formatLine({
      kind: "shared_pool",
      bp: 4000,
      poolSen: RM(60),
      people: 5,
      shareSen: RM(12),
    });
    expect(line).toBe("Shared 40%: RM60.00 between 5 people: RM12.00");
  });

  it("shows one decimal without trailing zero (1250 bp -> 12.5%)", () => {
    const line = formatLine({
      kind: "percent_share",
      bp: 1250,
      billSen: RM(100),
      shareSen: RM(12.5),
    });
    expect(line).toBe("12.5% of RM100.00: RM12.50");
  });

  it("shows two decimals without rounding to a whole (3333 bp -> 33.33%)", () => {
    const line = formatLine({
      kind: "percent_share",
      bp: 3333,
      billSen: RM(100),
      shareSen: RM(33.33),
    });
    expect(line).toBe("33.33% of RM100.00: RM33.33");
  });
});
