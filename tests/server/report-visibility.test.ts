// Report visibility tests (section 5.8): the manager sees everyone;
// others see house totals, plus individual amounts only for months they
// have an occupancy. Uses TEST_DATABASE_URL only; skips when unset.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill } from "../../src/server/bills";
import { getMonthReport } from "../../src/server/report";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

describe.skipIf(!dbAvailable)("report visibility (5.8)", () => {
  let houseId: string;
  let resident: string; // has occupancy in 2026-12
  let newcomer: string; // occupancy starts 2027-01: no occupancy in 2026-12
  let placeId: string;
  let managerSessionId: string;

  beforeAll(async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "Visibility Test House",
        link_hash: "v-" + Math.random().toString(36).slice(2),
        recovery_hash: "v-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;

    placeId = (
      await prisma.place.create({
        data: { house_id: houseId, label: "Room", has_ac: false, sort: 0 },
      })
    ).id;

    resident = (
      await prisma.person.create({
        data: { house_id: houseId, nickname: "Resident", sort: 0 },
      })
    ).id;
    newcomer = (
      await prisma.person.create({
        data: { house_id: houseId, nickname: "Newcomer", sort: 1 },
      })
    ).id;

    await prisma.occupancy.create({
      data: {
        house_id: houseId,
        person_id: resident,
        place_id: placeId,
        from_month: "2026-12",
      },
    });
    // Newcomer only from 2027-01.
    await prisma.occupancy.create({
      data: {
        house_id: houseId,
        person_id: newcomer,
        place_id: placeId,
        from_month: "2027-01",
      },
    });

    managerSessionId = (
      await prisma.session.create({
        data: {
          house_id: houseId,
          token_hash: "v-" + Math.random().toString(36).slice(2),
          is_manager: true,
          expires_at: new Date(Date.now() + 3600_000),
        },
      })
    ).id;
    void managerSessionId;

    await createBill(houseId, {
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

  it("the manager sees everyone's individual amounts", async () => {
    const view = await getMonthReport(houseId, "2026-12", null, true);
    const residentView = view.people.find((p) => p.personId === resident);
    expect(residentView?.visible).toBe(true);
    expect(residentView?.dueSen).toBe(10000);
  });

  it("a resident sees their own amounts in a month they lived there", async () => {
    const view = await getMonthReport(houseId, "2026-12", resident, false);
    const residentView = view.people.find((p) => p.personId === resident);
    expect(residentView?.visible).toBe(true);
    expect(residentView?.dueSen).toBe(10000);
    // house totals are always visible
    expect(view.house.billsTotalSen).toBe(10000);
  });

  it("a person whose occupancy starts after the month sees house totals only", async () => {
    const view = await getMonthReport(houseId, "2026-12", newcomer, false);
    // House totals visible...
    expect(view.house.billsTotalSen).toBe(10000);
    // ...individual amounts refused: every person masked.
    for (const p of view.people) {
      expect(p.visible).toBe(false);
      expect(p.dueSen).toBe(0);
      expect(p.shares).toHaveLength(0);
    }
    // and no unpaid list for non-managers.
    expect(view.unpaid).toEqual([]);
  });
});
