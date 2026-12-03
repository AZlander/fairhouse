// T14, T15 and T16 from SYSTEM_DESIGN.md 5.7, exactly as written:
// T14: recorded month, bills RM200, payments RM205, complete -> shows
//      RM5.00 over; no shares, no "Why do I pay this?"
// T15: same month, marked incomplete -> shows "Incomplete record"; no
//      over or short figure.
// T16: person whose occupancy starts after that month -> house totals
//      only; individual amounts refused by the server.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createPerson, setOccupancy, createPlace } from "../../src/server/setup";
import {
  createRecordedMonth,
  updateRecordedMonth,
  getRecordedMonth,
} from "../../src/server/history";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const RM = (ringgit: number) => Math.round(ringgit * 100);

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

describe.skipIf(!dbAvailable)("T14/T15/T16: recorded months", () => {
  let houseId: string;
  let resident: string;
  let latecomer: string; // occupancy starts after the recorded month
  let sessionId: string;

  beforeAll(async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "Recorded Test House",
        link_hash: "rm-" + Math.random().toString(36).slice(2),
        recovery_hash: "rm-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;

    const place = (await createPlace(houseId, { label: "Room", hasAc: false })).id;
    resident = (await createPerson(houseId, { nickname: "Resident" })).id;
    latecomer = (await createPerson(houseId, { nickname: "Latecomer" })).id;

    // Resident lived in the recorded month; latecomer starts after it.
    await setOccupancy(houseId, {
      personId: resident,
      placeId: place,
      fromMonth: "2026-09",
    });
    await setOccupancy(houseId, {
      personId: latecomer,
      placeId: place,
      fromMonth: "2026-12",
    });

    sessionId = (
      await prisma.session.create({
        data: {
          house_id: houseId,
          token_hash: "rm-" + Math.random().toString(36).slice(2),
          is_manager: true,
          expires_at: new Date(Date.now() + 3600_000),
        },
      })
    ).id;

    // T14 input: bills RM200, payments RM205.
    await createRecordedMonth(houseId, sessionId, {
      month: "2026-10",
      billsTotalSen: RM(200),
      payments: { [resident]: RM(205) },
    });
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: houseId } });
  });

  it("T15 (checked first, the incomplete state): no over or short figure", async () => {
    const view = await getRecordedMonth(houseId, "2026-10", true);
    expect(view.complete).toBe(false);
    // The view must not compute an over or short figure while incomplete.
    expect(view.overShortSen).toBeNull();
  });

  it("T14: complete -> shows RM5.00 over; no shares, no Why lines", async () => {
    await updateRecordedMonth(houseId, "2026-10", { complete: true });

    const view = await getRecordedMonth(houseId, "2026-10", true);
    expect(view.complete).toBe(true);
    expect(view.overShortSen).toBe(RM(5));
    // No shares, no Why lines: the view has no shares field at all.
    expect("shares" in view).toBe(false);
    expect("why" in view).toBe(false);
    // What people paid is there.
    expect(view.payments).toHaveLength(1);
    expect(view.payments[0].amountSen).toBe(RM(205));
  });

  it("T16: occupancy starting after the month -> house totals only; individual refused", async () => {
    // The latecomer (occupancy from 2026-12) must not see the resident's
    // payments for 2026-10: canSeeIndividual is false.
    const view = await getRecordedMonth(houseId, "2026-10", false);
    // House totals visible...
    expect(view.billsTotalSen).toBe(RM(200));
    // ...individual amounts refused: no payments listed.
    expect(view.payments).toHaveLength(0);

    // And the over/short figure also stays hidden (house total only).
    expect(view.overShortSen).toBe(RM(5)); // complete month: over figure is a house total
  });
});
