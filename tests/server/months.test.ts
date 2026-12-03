// T12 and T13 from SYSTEM_DESIGN.md 5.7, as server tests against
// TEST_DATABASE_URL (real close/reopen, frozen copies, audit events).
// T9's month: rent adjusted Master +20 Single -10, electricity pools
// 40/30/30 RM150, water RM63.01, groceries RM50 (A,B,E), wifi RM120,
// fee RM20 on C. Expected dues: 301.78, 301.77, 277.60, 257.60, 264.26.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill, recalculateOpenLiveMonths } from "../../src/server/bills";
import { createPlace, createPerson, setOccupancy, setAdjustment, createFee } from "../../src/server/setup";
import { closeMonth, reopenMonth } from "../../src/server/months";
import { getMonthReport } from "../../src/server/report";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const RM = (ringgit: number) => Math.round(ringgit * 100);

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

async function seedT9House() {
  const prisma = getTestPrisma();
  const house = await prisma.house.create({
    data: {
      name: "T12 House",
      link_hash: "t12-" + Math.random().toString(36).slice(2),
      recovery_hash: "t12-" + Math.random().toString(36).slice(2),
    },
  });

  const places = {
    master: await createPlace(house.id, { label: "Master", hasAc: true }),
    regular: await createPlace(house.id, { label: "Regular", hasAc: false }),
    single: await createPlace(house.id, { label: "Single", hasAc: false }),
  };
  const people = {
    A: await createPerson(house.id, { nickname: "A" }),
    B: await createPerson(house.id, { nickname: "B" }),
    C: await createPerson(house.id, { nickname: "C" }),
    D: await createPerson(house.id, { nickname: "D" }),
    E: await createPerson(house.id, { nickname: "E" }),
  };

  await setOccupancy(house.id, { personId: people.A.id, placeId: places.master.id, fromMonth: "2026-12" });
  await setOccupancy(house.id, { personId: people.B.id, placeId: places.master.id, fromMonth: "2026-12" });
  await setOccupancy(house.id, { personId: people.C.id, placeId: places.regular.id, fromMonth: "2026-12" });
  await setOccupancy(house.id, { personId: people.D.id, placeId: places.regular.id, fromMonth: "2026-12" });
  await setOccupancy(house.id, { personId: people.E.id, placeId: places.single.id, fromMonth: "2026-12" });

  await setAdjustment(house.id, {
    placeId: places.master.id,
    amountSen: RM(20),
    fromMonth: "2026-01",
  });
  await setAdjustment(house.id, {
    placeId: places.single.id,
    amountSen: RM(-10),
    fromMonth: "2026-01",
  });

  // T1: rent
  await createBill(house.id, {
    month: "2026-12",
    type: "rent",
    label: "Rent",
    amountSen: RM(1000),
    method: "adjusted",
    memberIds: [people.A.id, people.B.id, people.C.id, people.D.id, people.E.id],
    config: {},
  });
  // T2: electricity pools 40/30/30
  await createBill(house.id, {
    month: "2026-12",
    type: "electricity",
    label: "Electricity",
    amountSen: RM(150),
    method: "pools",
    memberIds: [people.A.id, people.B.id, people.C.id, people.D.id, people.E.id],
    config: { sharedBp: 4000, acBp: 3000, nonacBp: 3000 },
  });
  // T5: water equal
  await createBill(house.id, {
    month: "2026-12",
    type: "water",
    label: "Water",
    amountSen: RM(63.01),
    method: "equal",
    memberIds: [people.A.id, people.B.id, people.C.id, people.D.id, people.E.id],
    config: {},
  });
  // T7: groceries A, B, E
  await createBill(house.id, {
    month: "2026-12",
    type: "groceries",
    label: "Groceries",
    amountSen: RM(50),
    method: "equal",
    memberIds: [people.A.id, people.B.id, people.E.id],
    config: {},
  });
  // T8: wifi
  await createBill(house.id, {
    month: "2026-12",
    type: "wifi",
    label: "Wifi",
    amountSen: RM(120),
    method: "equal",
    memberIds: [people.A.id, people.B.id, people.C.id, people.D.id, people.E.id],
    config: {},
  });
  // T9: fee RM20 on C
  await createFee(house.id, {
    personId: people.C.id,
    label: "New-tenant fee",
    amountSen: RM(20),
    fromMonth: "2026-12",
  });

  return { house, people, places };
}

describe.skipIf(!dbAvailable)("T12/T13: close and reopen", () => {
  let ctx: Awaited<ReturnType<typeof seedT9House>>;
  let sessionId: string;

  beforeAll(async () => {
    ctx = await seedT9House();
    const prisma = getTestPrisma();
    const session = await prisma.session.create({
      data: {
        house_id: ctx.house.id,
        token_hash: "t12-" + Math.random().toString(36).slice(2),
        is_manager: true,
        expires_at: new Date(Date.now() + 3600_000),
      },
    });
    sessionId = session.id;
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: ctx.house.id } });
  });

  it("T9 baseline: dues match before closing", async () => {
    const view = await getMonthReport(ctx.house.id, "2026-12", null, true);
    const due: Record<string, number> = {};
    for (const p of view.people) due[p.nickname] = p.dueSen;
    expect(due).toEqual({
      A: RM(301.78),
      B: RM(301.77),
      C: RM(277.6),
      D: RM(257.6),
      E: RM(264.26),
    });
  });

  it("T12: after closing, changing the Single adjustment does not change the report", async () => {
    await closeMonth(ctx.house.id, sessionId, "2026-12");

    // Change the Single adjustment to -30 (from -10).
    await setAdjustment(ctx.house.id, {
      placeId: ctx.places.single.id,
      amountSen: RM(-30),
      fromMonth: "2026-01",
    });

    // Closed month: reads from the frozen copy; never recalculated.
    const view = await getMonthReport(ctx.house.id, "2026-12", null, true);
    expect(view.status).toBe("closed");
    const due: Record<string, number> = {};
    for (const p of view.people) due[p.nickname] = p.dueSen;
    expect(due).toEqual({
      A: RM(301.78),
      B: RM(301.77),
      C: RM(277.6),
      D: RM(257.6),
      E: RM(264.26),
    });
  });

  it("T13: reopening recalculates with -30; the old report is kept in audit_event", async () => {
    await reopenMonth(ctx.house.id, sessionId, "2026-12");

    const view = await getMonthReport(ctx.house.id, "2026-12", null, true);
    expect(view.status).toBe("open");

    // With Single -30 instead of -10: adjustments sum 20+20-30 = RM10
    // (was RM30). Rent base = (100000-1000)/5 = 19800, was 19400.
    // A/B: 21800 (+400); C/D: 19800 (+400); E: 16800 (-1600).
    // Other bills unchanged, so dues change by the same deltas.
    const due: Record<string, number> = {};
    for (const p of view.people) due[p.nickname] = p.dueSen;
    expect(due).toEqual({
      A: RM(305.78), // 301.78 + 4.00
      B: RM(305.77), // 301.77 + 4.00, minus the water leftover sen
      C: RM(281.6), // 277.60 + 4.00
      D: RM(261.6), // 257.60 + 4.00
      E: RM(248.26), // 264.26 - 16.00
    });

    // The old report is kept in audit_event.
    const prisma = getTestPrisma();
    const reopenEvent = await prisma.audit_event.findFirst({
      where: { house_id: ctx.house.id, month: "2026-12", action: "month_reopen" },
    });
    expect(reopenEvent).not.toBeNull();
    const oldReport = reopenEvent?.before as { people?: Array<{ nickname?: string; dueSen?: number }> } | null;
    expect(oldReport?.people).toBeDefined();

    // Close and reopen are always logged.
    const closeEvent = await prisma.audit_event.findFirst({
      where: { house_id: ctx.house.id, month: "2026-12", action: "month_close" },
    });
    expect(closeEvent).not.toBeNull();
  });
});
