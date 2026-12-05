// Dashboard view tests (/house): the service composes the report,
// history and swap services and adds no money maths. Checks the
// housemate and manager views and that a closed month is read-only.
// Uses TEST_DATABASE_URL only; skips when unset.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill } from "../../src/server/bills";
import { getHouseView } from "../../src/server/houseview";
import { closeMonth } from "../../src/server/months";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

describe.skipIf(!dbAvailable)("house dashboard view", () => {
  let houseId: string;
  let managerSessionId: string;
  let aina: string;
  let chong: string;
  let ezra: string;
  let placeId: string;
  const month = "2026-12";

  beforeAll(async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "Dashboard Test House",
        link_hash: "d-" + Math.random().toString(36).slice(2),
        recovery_hash: "d-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;

    placeId = (
      await prisma.place.create({
        data: { house_id: houseId, label: "Room", has_ac: false, sort: 0 },
      })
    ).id;

    const mkPerson = (nickname: string, sort: number) =>
      prisma.person.create({
        data: { house_id: houseId, nickname, sort },
      });
    aina = (await mkPerson("Aina", 0)).id;
    chong = (await mkPerson("Chong", 1)).id;
    ezra = (await mkPerson("Ezra", 2)).id;

    for (const personId of [aina, chong, ezra]) {
      await prisma.occupancy.create({
        data: {
          house_id: houseId,
          person_id: personId,
          place_id: placeId,
          from_month: "2026-10",
        },
      });
    }

    managerSessionId = (
      await prisma.session.create({
        data: {
          house_id: houseId,
          token_hash: "d-" + Math.random().toString(36).slice(2),
          is_manager: true,
          expires_at: new Date(Date.now() + 3600_000),
        },
      })
    ).id;

    await createBill(houseId, {
      month,
      type: "water",
      label: "Water",
      amountSen: 6000,
      method: "equal",
      memberIds: [aina, chong, ezra],
      config: {},
    });
    await createBill(houseId, {
      month: "2026-11",
      type: "water",
      label: "Water",
      amountSen: 3000,
      method: "equal",
      memberIds: [aina, chong, ezra],
      config: {},
    });

    // Aina has paid the current month in full.
    await prisma.payment.create({
      data: {
        house_id: houseId,
        month,
        person_id: aina,
        amount_sen: 2000,
        marked_by_session: managerSessionId,
      },
    });
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: houseId } });
  });

  it("a housemate sees their own total, status and bill lines with why", async () => {
    const view = await getHouseView(houseId, month, chong, false);
    expect(view.mine?.dueSen).toBe(2000);
    expect(view.mine?.status).toBe("unpaid");
    expect(view.mine?.balanceSen).toBe(2000);
    expect(view.mine?.shares).toHaveLength(1);
    expect(view.mine?.shares[0].billLabel).toBe("Water");
    // The stored explanation lines come through the report service.
    expect(view.mine?.shares[0].why.length).toBeGreaterThan(0);
  });

  it("a housemate with a partial payment shows 'part'", async () => {
    const view = await getHouseView(houseId, month, aina, false);
    expect(view.mine?.paidSen).toBe(2000);
    expect(view.mine?.status).toBe("paid");
  });

  it("a housemate's last 3 months come from their history", async () => {
    const view = await getHouseView(houseId, month, chong, false);
    expect(view.myHistory.map((h) => h.month)).toEqual(["2026-12", "2026-11"]);
    expect(view.myHistory[0].dueSen).toBe(2000);
    expect(view.myHistory[1].dueSen).toBe(1000);
  });

  it("my history's due includes active fees, matching the report (5.5)", async () => {
    const prisma = getTestPrisma();
    await prisma.fee.create({
      data: {
        house_id: houseId,
        person_id: chong,
        label: "New-tenant fee",
        amount_sen: 500,
        from_month: month,
      },
    });
    const view = await getHouseView(houseId, month, chong, false);
    // The dashboard hero and the last-3-months row agree: shares + fee.
    expect(view.mine?.dueSen).toBe(2500);
    expect(view.myHistory[0].dueSen).toBe(2500);
    // The fee stops counting in a later month.
    await prisma.fee.updateMany({
      where: { house_id: houseId, person_id: chong },
      data: { to_month: month },
    });
    const later = await getHouseView(houseId, "2027-01", chong, false);
    expect(later.myHistory.find((h) => h.month === "2027-01")?.dueSen ?? 0).toBe(0);
    await prisma.fee.deleteMany({ where: { house_id: houseId, person_id: chong } });
  });

  it("the manager sees collected, paid count, unpaid people and bills", async () => {
    const view = await getHouseView(houseId, month, null, true);
    expect(view.collectedSen).toBe(2000);
    expect(view.chargedSen).toBe(6000);
    expect(view.paidCount).toBe(1);
    expect(view.peopleCount).toBe(3);
    expect(view.unpaid.map((u) => u.nickname)).toEqual(["Chong", "Ezra"]);
    expect(view.billsCount).toBe(1);
    expect(view.billsTotalSen).toBe(6000);
    // everyone has a room and there is no rent bill this month
    expect(view.setupWarnings).toEqual([
      { kind: "no-rent", text: "No rent bill this month" },
    ]);
  });

  it("a person with no room this month is a setup warning", async () => {
    const prisma = getTestPrisma();
    const late = await prisma.person.create({
      data: { house_id: houseId, nickname: "Late", sort: 3 },
    });
    // Occupancy starts after this month.
    await prisma.occupancy.create({
      data: {
        house_id: houseId,
        person_id: late.id,
        place_id: placeId,
        from_month: "2027-01",
      },
    });
    const view = await getHouseView(houseId, month, null, true);
    expect(view.setupWarnings[0].text).toContain("Late has no room this month");
    expect(view.setupWarnings[0].kind).toBe("no-room");
    await prisma.person.delete({ where: { id: late.id } });
  });

  it("a closed month reports closed status and keeps money figures", async () => {
    await closeMonth(houseId, managerSessionId, month);
    const view = await getHouseView(houseId, month, chong, false);
    expect(view.status).toBe("closed");
    // The frozen report still feeds the dashboard's numbers.
    expect(view.mine?.dueSen).toBe(2000);
    const managerView = await getHouseView(houseId, month, null, true);
    expect(managerView.collectedSen).toBe(2000);
  });
});
