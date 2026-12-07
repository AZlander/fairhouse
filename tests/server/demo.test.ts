// Demo house tests: creation through the real services, view-as refused
// for non-demo houses, and demo housekeeping.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createDemoHouse, demoViewAs, demoLeave, demoMonths } from "../../src/server/demo";
import { getMonthReport } from "../../src/server/report";
import { getSwapRoundView } from "../../src/server/swap";
import { markPaid } from "../../src/server/payments";
import { closeMonth } from "../../src/server/months";
import { sessionView } from "../../src/server/sessions";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

// Set before any service import runs at module scope.
if (TEST_URL) process.env.DATABASE_URL = TEST_URL;

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

describe.skipIf(!dbAvailable)("demo house", () => {
  let demo: Awaited<ReturnType<typeof createDemoHouse>>;
  let realHouseId: string;
  let realSessionId: string;

  beforeAll(async () => {
    demo = await createDemoHouse();

    // A real (non-demo) house for the view-as refusal test.
    const prisma = getTestPrisma();
    const real = await prisma.house.create({
      data: {
        name: "Real House",
        link_hash: "rd-" + Math.random().toString(36).slice(2),
        recovery_hash: "rd-" + Math.random().toString(36).slice(2),
      },
    });
    realHouseId = real.id;
    const person = await prisma.person.create({
      data: { house_id: realHouseId, nickname: "RealPerson", sort: 0 },
    });
    realSessionId = (
      await prisma.session.create({
        data: {
          house_id: realHouseId,
          token_hash: "rd-" + Math.random().toString(36).slice(2),
          is_manager: true,
          person_id: person.id,
          expires_at: new Date(Date.now() + 3600_000),
        },
      })
    ).id;
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: demo.houseId } });
    await prisma.house.delete({ where: { id: realHouseId } });
  });

  it("creates a demo house with the invented five people and expiry", async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.findUnique({ where: { id: demo.houseId } });
    expect(house?.is_demo).toBe(true);
    expect(house?.expires_at).not.toBeNull();
    const people = await prisma.person.findMany({
      where: { house_id: demo.houseId },
      orderBy: { sort: "asc" },
    });
    expect(people.map((p) => p.nickname)).toEqual(["Aina", "Ben", "Chong", "Divya", "Ezra"]);
  });

  it("the closed month exists and reads from the frozen copy", async () => {
    const prisma = getTestPrisma();
    const closed = await prisma.house_month.findFirst({
      where: { house_id: demo.houseId, status: "closed" },
    });
    expect(closed).not.toBeNull();
    expect(closed?.report).not.toBeNull();

    const view = await getMonthReport(demo.houseId, closed!.month, null, true);
    expect(view.status).toBe("closed");
    // T9-shaped dues: five people, shares + a RM20 fee on Chong.
    expect(view.people).toHaveLength(5);
  });

  it("the demo has a closed swap round where everyone chose their own place", async () => {
    const prisma = getTestPrisma();
    const round = await prisma.swap_round.findFirst({
      where: { house_id: demo.houseId, status: "closed" },
    });
    expect(round).not.toBeNull();
    const view = await getSwapRoundView(demo.houseId, round!.id, null);
    expect(view.everyoneAnsweredAndOwn).toBe(true);
  });

  it("view-as is refused for a non-demo house", async () => {
    const prisma = getTestPrisma();
    const other = await prisma.person.create({
      data: { house_id: realHouseId, nickname: "OtherPerson", sort: 1 },
    });
    await expect(demoViewAs(realSessionId, other.id)).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
    await prisma.person.delete({ where: { id: other.id } });
  });

  it("view-as sets the viewed person, keeps the manager's own person_id", async () => {
    const prisma = getTestPrisma();
    const session = await prisma.session.findFirst({
      where: { house_id: demo.houseId, is_manager: true },
    });
    const ezra = await prisma.person.findFirst({
      where: { house_id: demo.houseId, nickname: "Ezra" },
    });
    const ownPerson = session!.person_id;
    await demoViewAs(session!.id, ezra!.id);
    const updated = await prisma.session.findUnique({ where: { id: session!.id } });
    // view_as holds the viewed person; person_id stays the manager's own.
    expect(updated?.view_as).toBe(ezra!.id);
    expect(updated?.person_id).toBe(ownPerson);
    expect(updated?.is_manager).toBe(true); // manager right kept underneath

    // readSession's swap: the viewed person, not a manager.
    const view = sessionView(updated!, true);
    expect(view.personId).toBe(ezra!.id);
    expect(view.isManager).toBe(false);

    // Back to manager clears it.
    await demoViewAs(session!.id, null);
    const cleared = await prisma.session.findUnique({ where: { id: session!.id } });
    expect(cleared?.view_as).toBeNull();
    const backView = sessionView(cleared!, true);
    expect(backView.personId).toBe(ownPerson);
    expect(backView.isManager).toBe(true);
  });

  it("view-as refuses the manager's own person: it would strand the session", async () => {
    const prisma = getTestPrisma();
    const session = await prisma.session.findFirst({
      where: { house_id: demo.houseId, is_manager: true, person_id: { not: null } },
    });
    await expect(
      demoViewAs(session!.id, session!.person_id!)
    ).rejects.toMatchObject({ status: 400, code: "INVALID" });
    const unchanged = await prisma.session.findUnique({
      where: { id: session!.id },
    });
    expect(unchanged?.view_as).toBeNull();
  });

  it("leave revokes a demo session row and keeps the demo house", async () => {
    const prisma = getTestPrisma();
    const person = await prisma.person.findFirst({
      where: { house_id: demo.houseId, nickname: "Ben" },
    });
    const session = await prisma.session.create({
      data: {
        house_id: demo.houseId,
        token_hash: "lv-" + Math.random().toString(36).slice(2),
        is_manager: true,
        person_id: person!.id,
        view_as: null,
        expires_at: new Date(Date.now() + 3600_000),
      },
    });
    await demoLeave(session.id);
    // The row stays (payments and audit events reference it) but is
    // revoked: readSession treats an expired row as no session.
    const row = await prisma.session.findUnique({ where: { id: session.id } });
    expect(row).not.toBeNull();
    expect(row!.expires_at.getTime()).toBeLessThan(Date.now());
    expect(row!.person_id).toBeNull();
    expect(row!.view_as).toBeNull();
    const view = sessionView(row!, true);
    expect(view.personId).toBeNull();
    // The house itself survives; it expires on its own.
    const house = await prisma.house.findUnique({ where: { id: demo.houseId } });
    expect(house?.is_demo).toBe(true);
  });

  it("leaving after recording a payment keeps the payment and its session link", async () => {
    const prisma = getTestPrisma();
    const person = await prisma.person.findFirst({
      where: { house_id: demo.houseId, nickname: "Chong" },
    });
    const session = await prisma.session.create({
      data: {
        house_id: demo.houseId,
        token_hash: "lv-" + Math.random().toString(36).slice(2),
        is_manager: true,
        expires_at: new Date(Date.now() + 3600_000),
      },
    });
    // markPaid writes payment.marked_by_session = this session, which used
    // to make the leave-delete violate the foreign key (P2003).
    await markPaid(demo.houseId, session.id, {
      month: demoMonths()[2], // the open month
      personId: person!.id,
      amountSen: 500,
    });
    const payment = await prisma.payment.findFirst({
      where: { house_id: demo.houseId, person_id: person!.id, month: demoMonths()[2] },
      orderBy: { marked_at: "desc" },
    });
    expect(payment?.marked_by_session).toBe(session.id);

    await expect(demoLeave(session.id)).resolves.toBeUndefined();
    const kept = await prisma.payment.findUnique({ where: { id: payment!.id } });
    expect(kept).not.toBeNull();
    expect(kept!.marked_by_session).toBe(session.id);
  });

  it("leaving after closing a month keeps the audit event and its session link", async () => {
    const prisma = getTestPrisma();
    const session = await prisma.session.create({
      data: {
        house_id: demo.houseId,
        token_hash: "lv-" + Math.random().toString(36).slice(2),
        is_manager: true,
        expires_at: new Date(Date.now() + 3600_000),
      },
    });
    // closeMonth writes an audit_event with this session_id, which used
    // to make the leave-delete violate the foreign key (P2003).
    const month = demoMonths()[2];
    await closeMonth(demo.houseId, session.id, month);
    const event = await prisma.audit_event.findFirst({
      where: { house_id: demo.houseId, month, session_id: session.id },
    });
    expect(event?.action).toBe("month_close");

    await expect(demoLeave(session.id)).resolves.toBeUndefined();
    const kept = await prisma.audit_event.findUnique({ where: { id: event!.id } });
    expect(kept).not.toBeNull();
    expect(kept!.session_id).toBe(session.id);
  });

  it("leave is refused for a real house session", async () => {
    await expect(demoLeave(realSessionId)).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
    const prisma = getTestPrisma();
    const kept = await prisma.session.findUnique({
      where: { id: realSessionId },
    });
    expect(kept).not.toBeNull();
  });
});
