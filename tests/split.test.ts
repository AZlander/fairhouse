// Acceptance tests T1-T8 and T11 from SYSTEM_DESIGN.md 5.7.
// Expected values are copied exactly; never change them to make a test pass.
import { describe, expect, it } from "vitest";
import { splitBill } from "../src/engine/split";
import {
  places,
  persons,
  sharesByPerson,
  members,
  electricityGap,
  electricityPools,
  equalBill,
  rentBill,
} from "./fixtures";

const RM = (ringgit: number) => Math.round(ringgit * 100);

const ctx = (billMembers = members) => ({
  members: billMembers,
  places,
  people: persons,
});

describe("T1: rent, adjusted, Master +20, Single -10", () => {
  it("splits RM1,000 as 214.00, 214.00, 194.00, 194.00, 184.00", () => {
    const result = splitBill({
      bill: rentBill(RM(1000), { master: RM(20), single: RM(-10) }),
      rounding: "exact",
      ...ctx(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sharesByPerson(result)).toEqual({
      A: RM(214.0),
      B: RM(214.0),
      C: RM(194.0),
      D: RM(194.0),
      E: RM(184.0),
    });
  });
});

describe("T2: electricity RM150, pools 40/30/30", () => {
  it("splits as 34.50, 34.50, 27.00, 27.00, 27.00", () => {
    const result = splitBill({
      bill: electricityPools(RM(150), 4000, 3000, 3000),
      rounding: "exact",
      ...ctx(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sharesByPerson(result)).toEqual({
      A: RM(34.5),
      B: RM(34.5),
      C: RM(27.0),
      D: RM(27.0),
      E: RM(27.0),
    });
  });
});

describe("T3: electricity RM100.01, pools 40/30/30", () => {
  it("splits as 23.01, 23.00, 18.00, 18.00, 18.00", () => {
    const result = splitBill({
      bill: electricityPools(RM(100.01), 4000, 3000, 3000),
      rounding: "exact",
      ...ctx(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sharesByPerson(result)).toEqual({
      A: RM(23.01),
      B: RM(23.0),
      C: RM(18.0),
      D: RM(18.0),
      E: RM(18.0),
    });
  });
});

describe("T4: electricity RM150, gap RM10", () => {
  it("splits as 36.00, 36.00, 26.00, 26.00, 26.00", () => {
    const result = splitBill({
      bill: electricityGap(RM(150), RM(10)),
      rounding: "exact",
      ...ctx(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sharesByPerson(result)).toEqual({
      A: RM(36.0),
      B: RM(36.0),
      C: RM(26.0),
      D: RM(26.0),
      E: RM(26.0),
    });
  });
});

describe("T5: water RM63.01, equal, exact", () => {
  it("splits as 12.61, 12.60, 12.60, 12.60, 12.60", () => {
    const result = splitBill({
      bill: equalBill(RM(63.01)),
      rounding: "exact",
      ...ctx(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sharesByPerson(result)).toEqual({
      A: RM(12.61),
      B: RM(12.6),
      C: RM(12.6),
      D: RM(12.6),
      E: RM(12.6),
    });
  });
});

describe("T6: water RM63.01, equal, up5", () => {
  it("splits as 12.65 each with surplus 0.24", () => {
    const result = splitBill({
      bill: equalBill(RM(63.01)),
      rounding: "up5",
      ...ctx(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sharesByPerson(result)).toEqual({
      A: RM(12.65),
      B: RM(12.65),
      C: RM(12.65),
      D: RM(12.65),
      E: RM(12.65),
    });
    expect(result.surplusSen).toBe(RM(0.24));
  });
});

describe("T7: groceries RM50, members A, B, E", () => {
  it("splits as A 16.67, B 16.67, E 16.66", () => {
    const groceriesMembers = [members[0], members[1], members[4]];
    const result = splitBill({
      bill: equalBill(RM(50), groceriesMembers),
      rounding: "exact",
      ...ctx(groceriesMembers),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sharesByPerson(result)).toEqual({
      A: RM(16.67),
      B: RM(16.67),
      E: RM(16.66),
    });
  });
});

describe("T8: wifi RM120, equal", () => {
  it("splits as 24.00 each", () => {
    const result = splitBill({
      bill: { ...equalBill(RM(120)), type: "wifi" },
      rounding: "exact",
      ...ctx(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sharesByPerson(result)).toEqual({
      A: RM(24.0),
      B: RM(24.0),
      C: RM(24.0),
      D: RM(24.0),
      E: RM(24.0),
    });
  });
});

describe("T11: validation rejects bad input", () => {
  it("rejects percent that does not total 10000 bp", () => {
    const result = splitBill({
      bill: {
        amountSen: RM(100),
        type: "other",
        method: "percent",
        config: {
          percents: { A: 3333, B: 3333, C: 3333, D: 0, E: 0 },
        },
        members,
      },
      rounding: "exact",
      ...ctx(),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("PERCENT_TOTAL");
  });

  it("rejects custom that is 1 sen short of the bill", () => {
    const result = splitBill({
      bill: {
        amountSen: RM(100),
        type: "other",
        method: "custom",
        config: {
          amounts: {
            A: RM(20),
            B: RM(20),
            C: RM(20),
            D: RM(20),
            E: RM(19.99),
          },
        },
        members,
      },
      rounding: "exact",
      ...ctx(),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("CUSTOM_TOTAL");
  });

  it("rejects pools with a non-zero AC pool but no AC people", () => {
    const noAcMembers = [members[2], members[3], members[4]]; // C, D, E only
    const result = splitBill({
      bill: {
        amountSen: RM(100),
        type: "electricity",
        method: "pools",
        config: { sharedBp: 4000, acBp: 3000, nonacBp: 3000 },
        members: noAcMembers,
      },
      rounding: "exact",
      ...ctx(noAcMembers),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("EMPTY_AC_POOL");
  });

  it("rejects pools with a non-zero non-AC pool but no non-AC people", () => {
    const acOnlyMembers = [members[0], members[1]]; // A, B only
    const result = splitBill({
      bill: {
        amountSen: RM(100),
        type: "electricity",
        method: "pools",
        config: { sharedBp: 4000, acBp: 3000, nonacBp: 3000 },
        members: acOnlyMembers,
      },
      rounding: "exact",
      ...ctx(acOnlyMembers),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("EMPTY_NONAC_POOL");
  });
});
