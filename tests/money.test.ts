// Unit tests for the shared screen money formatter and money-input
// parsers (src/lib/money.ts).
import { describe, expect, it } from "vitest";
import { rm, parseRM, parseSignedRM } from "../src/lib/money";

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

describe("parseRM", () => {
  it("parses unsigned ringgit with up to two decimals", () => {
    expect(parseRM("20")).toBe(2000);
    expect(parseRM("10.50")).toBe(1050);
    expect(parseRM(" 1300 ")).toBe(130000);
  });

  it("rejects signs, extra decimals and empty text", () => {
    expect(parseRM("-10")).toBeNull();
    expect(parseRM("10.505")).toBeNull();
    expect(parseRM("")).toBeNull();
  });
});

describe("parseSignedRM", () => {
  it("parses negative amounts with the minus or Unicode minus", () => {
    expect(parseSignedRM("-10")).toBe(-1000);
    expect(parseSignedRM("-10.50")).toBe(-1050);
    expect(parseSignedRM("−5")).toBe(-500);
  });

  it("still parses positive amounts like parseRM", () => {
    expect(parseSignedRM("10.50")).toBe(1050);
    expect(parseSignedRM("0")).toBe(0);
  });

  it("rejects a bare minus, extra decimals and other junk", () => {
    expect(parseSignedRM("-")).toBeNull();
    expect(parseSignedRM("−")).toBeNull();
    expect(parseSignedRM("10.505")).toBeNull();
    expect(parseSignedRM("")).toBeNull();
    expect(parseSignedRM("+-10")).toBeNull();
    expect(parseSignedRM("10-")).toBeNull();
  });
});
