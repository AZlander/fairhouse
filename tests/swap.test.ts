// Acceptance test T10 from SYSTEM_DESIGN.md 5.7:
// swap prices for T9's month.
import { describe, expect, it } from "vitest";
import { computeSwapPrices } from "../src/engine/swap";
import {
  electricityPools,
  equalBill,
  members,
  places,
  persons,
  rentBill,
} from "./fixtures";

const RM = (ringgit: number) => Math.round(ringgit * 100);

describe("T10: swap prices", () => {
  it("gives Master 285.10, Regular 257.60, Single 247.60", () => {
    const prices = computeSwapPrices({
      bills: [
        rentBill(RM(1000), { master: RM(20), single: RM(-10) }), // T1
        electricityPools(RM(150), 4000, 3000, 3000), // T2
        equalBill(RM(63.01)), // T5
        { ...equalBill(RM(120)), type: "wifi" }, // T8
      ],
      members,
      places,
      people: persons,
      rounding: "exact",
    });
    expect(prices.ok).toBe(true);
    if (!prices.ok) return;

    const byPlace: Record<string, number> = {};
    for (const p of prices.places) {
      byPlace[p.placeId] = p.priceSen;
    }
    expect(byPlace).toEqual({
      master: RM(285.1),
      regular: RM(257.6),
      single: RM(247.6),
    });
  });
});
