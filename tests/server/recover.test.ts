// Recovery tests: a manager session that recorded a payment and closed a
// month must still be revocable by recoverManagerSession. The old
// deleteMany violated the payment_marked_by_session / audit_event foreign
// keys (P2003); revoking (expire + unbind) keeps the rows.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createPerson } from "../../src/server/setup";
import { markPaid } from "../../src/server/payments";
import { closeMonth } from "../../src/server/months";
import { recoverManagerSession } from "../../src/server/houses";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

describe.skipIf(!dbAvailable)("recover manager session", () => {
  let houseId: string;
  let personId: string;
  let oldSessionId: string;
  let newSessionId: string;
  let paymentId: string;
  let auditEventIds: string[];

  const MONTH = "2026-12";

  beforeAll(async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "Recover House",
        link_hash: "rc-" + Math.random().toString(36).slice(2),
        recovery_hash: "rc-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;
    const person = await createPerson(houseId, { nickname: "ManagerPerson" });
    personId = person.id;

    // The manager session, bound to a name, records a payment and closes
    // the month: both rows reference it.
    oldSessionId = (
      await prisma.session.create({
        data: {
          house_id: houseId,
          token_hash: "rc-" + Math.random().toString(36).slice(2),
          is_manager: true,
          person_id: personId,
          expires_at: new Date(Date.now() + 3600_000),
        },
      })
    ).id;
    paymentId = await markPaid(houseId, oldSessionId, {
      month: MONTH,
      personId,
      amountSen: 100,
    });
    await closeMonth(houseId, oldSessionId, MONTH);

    // The fresh session recovery hands the manager.
    newSessionId = (
      await prisma.session.create({
        data: {
          house_id: houseId,
          token_hash: "rc-" + Math.random().toString(36).slice(2),
          is_manager: true,
          expires_at: new Date(Date.now() + 3600_000),
        },
      })
    ).id;

    auditEventIds = (
      await prisma.audit_event.findMany({
        where: { house_id: houseId, session_id: oldSessionId },
        select: { id: true },
      })
    ).map((e) => e.id);
    expect(auditEventIds.length).toBeGreaterThan(0);
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: houseId } });
  });

  it("revokes the old manager session instead of deleting it, with history intact", async () => {
    const prisma = getTestPrisma();
    await expect(
      recoverManagerSession(houseId, newSessionId)
    ).resolves.toBeUndefined();

    // The old session row stays (history references it) but is revoked:
    // expired and unbound.
    const old = await prisma.session.findUnique({ where: { id: oldSessionId } });
    expect(old).not.toBeNull();
    expect(old!.expires_at.getTime()).toBeLessThan(Date.now());
    expect(old!.person_id).toBeNull();

    // The new session got the manager's name.
    const fresh = await prisma.session.findUnique({ where: { id: newSessionId } });
    expect(fresh?.person_id).toBe(personId);

    // The payment and audit events are untouched.
    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(payment?.marked_by_session).toBe(oldSessionId);
    const events = await prisma.audit_event.findMany({
      where: { id: { in: auditEventIds } },
    });
    expect(events).toHaveLength(auditEventIds.length);
    for (const e of events) {
      expect(e.session_id).toBe(oldSessionId);
    }
  });
});
