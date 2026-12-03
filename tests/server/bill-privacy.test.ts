// Bill privacy tests (5.8): policy level + data level. An unclaimed
// session and a person without occupancy cannot see another person's
// share through any bills endpoint. Bill detail (members and shares) is
// manager-only; the bill list shows label, type and amount only to
// non-managers.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill, getBill } from "../../src/server/bills";
import { createPerson, setOccupancy } from "../../src/server/setup";
import { billsListPolicy, billDetailPolicy, refuseUnclaimed } from "../../src/server/policy";
import type { HouseSession } from "../../src/server/sessions";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

// Sessions for policy checks (pure functions take a HouseSession).
const sessionOf = (over: Partial<HouseSession>): HouseSession => ({
  id: "s-test",
  houseId: "h-test",
  personId: null,
  isManager: false,
  expiresAt: new Date(Date.now() + 3600_000),
  ...over,
});

describe.skipIf(!dbAvailable)("bill privacy (5.8)", () => {
  let houseId: string;
  let resident: string;
  let billId: string;

  beforeAll(async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "Bill Privacy House",
        link_hash: "bp-" + Math.random().toString(36).slice(2),
        recovery_hash: "bp-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;

    const place = await prisma.place.create({
      data: { house_id: houseId, label: "Room", has_ac: false, sort: 0 },
    });

    resident = (await createPerson(houseId, { nickname: "Resident" })).id;

    await setOccupancy(houseId, {
      personId: resident,
      placeId: place.id,
      fromMonth: "2026-12",
    });

    billId = await createBill(houseId, {
      month: "2026-12",
      type: "water",
      label: "Water",
      amountSen: 10000,
      method: "equal",
      memberIds: [resident],
      config: {},
    });
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: houseId } });
  });

  it("an unclaimed session is refused at the bills list and report", () => {
    const unclaimed = sessionOf({ personId: null, isManager: false });
    expect(billsListPolicy(unclaimed).allowed).toBe(false);
    expect(() => refuseUnclaimed(unclaimed)).toThrowError(/Pick your name/);
  });

  it("a claimed non-manager can list bills but sees no members (route strips them)", () => {
    const claimed = sessionOf({ personId: resident, isManager: false });
    const policy = billsListPolicy(claimed);
    if (!policy.allowed) throw new Error("claimed session should be allowed");
    expect(policy.includeMembers).toBe(false);
  });

  it("bill detail is manager-only: resident and unclaimed sessions are refused", () => {
    const claimed = sessionOf({ personId: resident, isManager: false });
    const unclaimed = sessionOf({ personId: null, isManager: false });
    const manager = sessionOf({ personId: resident, isManager: true });
    expect(billDetailPolicy(claimed)).toBe(false);
    expect(billDetailPolicy(unclaimed)).toBe(false);
    expect(billDetailPolicy(manager)).toBe(true);
  });

  it("a session from another house cannot read this bill (404)", async () => {
    const prisma = getTestPrisma();
    const other = await prisma.house.create({
      data: {
        name: "Other House",
        link_hash: "bp2-" + Math.random().toString(36).slice(2),
        recovery_hash: "bp2-" + Math.random().toString(36).slice(2),
      },
    });
    await expect(getBill(other.id, billId)).rejects.toMatchObject({ status: 404 });
    await prisma.house.delete({ where: { id: other.id } });
  });

  it("the bill's stored shares exist (the data is there; only access is gated)", async () => {
    const prisma = getTestPrisma();
    const shares = await prisma.bill_share.findMany({ where: { bill_id: billId } });
    expect(shares).toHaveLength(1);
    expect(shares[0].person_id).toBe(resident);
    expect(shares[0].amount_sen).toBe(10000);
  });
});
