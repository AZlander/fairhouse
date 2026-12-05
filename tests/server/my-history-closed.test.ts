// Closed months in my history: the due comes from the month's frozen
// report (house_month.report), not from live fees. Today deleting a fee,
// or adding one with an old from_month, changes a closed month's due in
// history while the frozen report keeps the old figure. Also covers the
// open-month behaviour: live shares plus active fees, which still move.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill } from "../../src/server/bills";
import { createFee, createPerson, createPlace, setOccupancy } from "../../src/server/setup";
import { closeMonth } from "../../src/server/months";
import { getMyHistory } from "../../src/server/history";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const RM = (ringgit: number) => Math.round(ringgit * 100);

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

describe.skipIf(!dbAvailable)("my history, closed months", () => {
  let houseId: string;
  let aPerson: string; // has the fee in the closed month
  let bPerson: string;
  let sessionId: string;
  let feeId: string;

  beforeAll(async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "My History House",
        link_hash: "mh-" + Math.random().toString(36).slice(2),
        recovery_hash: "mh-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;

    const place = (await createPlace(houseId, { label: "Room", hasAc: false })).id;
    aPerson = (await createPerson(houseId, { nickname: "Fee Payer" })).id;
    bPerson = (await createPerson(houseId, { nickname: "Plain" })).id;
    await setOccupancy(houseId, { personId: aPerson, placeId: place, fromMonth: "2026-10" });
    await setOccupancy(houseId, { personId: bPerson, placeId: place, fromMonth: "2026-10" });

    await createBill(houseId, {
      month: "2026-11",
      type: "rent",
      label: "Rent",
      amountSen: RM(100),
      method: "equal",
      memberIds: [aPerson, bPerson],
      config: {},
    });
    const fee = await createFee(houseId, {
      personId: aPerson,
      label: "Parking",
      amountSen: RM(20),
      fromMonth: "2026-11",
    });
    feeId = fee.id;

    const session = await prisma.session.create({
      data: {
        house_id: houseId,
        token_hash: "mh-" + Math.random().toString(36).slice(2),
        is_manager: true,
        expires_at: new Date(Date.now() + 3600_000),
      },
    });
    sessionId = session.id;

    await closeMonth(houseId, sessionId, "2026-11");
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: houseId } });
  });

  it("closed month: due comes from the frozen report, not live fees", async () => {
    const before = await getMyHistory(houseId, aPerson);
    const closedRow = before.find((m) => m.month === "2026-11");
    expect(closedRow?.label).toBe("Closed");
    expect(closedRow?.dueSen).toBe(RM(70)); // RM50 share + RM20 fee
  });

  it("deleting the fee after closing leaves the closed month's due unchanged", async () => {
    const prisma = getTestPrisma();
    await prisma.fee.delete({ where: { id: feeId } });

    const after = await getMyHistory(houseId, aPerson);
    const closedRow = after.find((m) => m.month === "2026-11");
    expect(closedRow?.dueSen).toBe(RM(70)); // the frozen figure stays
  });

  it("adding a fee with an old from_month after closing leaves the closed month's due unchanged", async () => {
    await createFee(houseId, {
      personId: aPerson,
      label: "Late fee",
      amountSen: RM(15),
      fromMonth: "2026-11", // old: active in the closed month, live view
    });

    const after = await getMyHistory(houseId, aPerson);
    const closedRow = after.find((m) => m.month === "2026-11");
    expect(closedRow?.dueSen).toBe(RM(70)); // still the frozen figure
  });

  it("open months keep the live shares plus fees", async () => {
    // A new open month: live figures again, including the late fee that
    // started in the closed month (from_month 2026-11, no end).
    await createBill(houseId, {
      month: "2026-12",
      type: "water",
      label: "Water",
      amountSen: RM(100),
      method: "equal",
      memberIds: [aPerson, bPerson],
      config: {},
    });

    const mine = await getMyHistory(houseId, aPerson);
    const openRow = mine.find((m) => m.month === "2026-12");
    expect(openRow?.label).toBe("Open, may change");
    expect(openRow?.dueSen).toBe(RM(65)); // RM50 share + RM15 late fee
  });
});
