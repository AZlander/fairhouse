// Unit tests for the shared screen money formatter (src/lib/money.ts).
import { describe, expect, it } from "vitest";
import { rm } from "../src/lib/money";

describe("rm", () => {
  it("formats sen as ringgit with two decimals", () => {
    expect(rm(0)).toBe("RM0.00");
    expect(rm(5)).toBe("RM0.05");
    expect(rm(6540)).toBe("RM65.40");
  });

  it("adds the thousands comma", () => {
    expect(rm(130000)).toBe("RM1,300.00");
    expect(rm(153540)).toBe("RM1,535.40");
    expect(rm(100000000)).toBe("RM1,000,000.00");
  });

  it("keeps the minus sign in front for negative amounts", () => {
    expect(rm(-1000)).toBe("-RM10.00");
    expect(rm(-5)).toBe("-RM0.05");
  });

  it("matches the engine formatter's output for non-negative amounts", async () => {
    const { formatLine } = await import("../src/engine/format");
    // formatLine's "equal_split" prints the bill via the engine's own rm.
    const engine = formatLine({
      kind: "equal_split",
      billSen: 130000,
      people: 5,
      shareSen: 26000,
    });
    expect(engine).toContain("RM1,300.00");
    expect(engine).toContain(rm(130000));
  });
});
