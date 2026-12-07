// Unit tests for the home screen's status mapping: a negative balance
// (paid more than charged) is "over", not "paid".
import { describe, expect, it } from "vitest";
import { mineStatus } from "../src/server/houseview";

describe("mineStatus", () => {
  it("paid more than due is 'over'", () => {
    expect(mineStatus(7445, 7552, -107)).toBe("over");
  });

  it("paid exactly the due amount is 'paid'", () => {
    expect(mineStatus(7445, 7445, 0)).toBe("paid");
  });

  it("partly paid is 'part'", () => {
    expect(mineStatus(7445, 5000, 2445)).toBe("part");
  });

  it("nothing paid is 'unpaid'", () => {
    expect(mineStatus(7445, 0, 7445)).toBe("unpaid");
  });

  it("nothing due is 'nothing'", () => {
    expect(mineStatus(0, 0, 0)).toBe("nothing");
  });
});
