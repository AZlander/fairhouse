// Demo house service (section 6 "Judge"). Each visitor gets a fresh
// private copy of the invented five-person house from 5.7, built through
// the real services: bills via the engine, closeMonth for the closed
// month, the real swap round flow. Expires after 7 days. All people and
// amounts are invented.
import { getPrisma } from "./db";
import { generateToken, hashToken } from "./crypto";
import { ApiError } from "./api";
import { createPlace, createPerson, setOccupancy, setAdjustment, createFee } from "./setup";
import { createBill } from "./bills";
import { closeMonth } from "./months";
import { openSwapRound, saveChoice, closeSwapRound } from "./swap";

const RM = (ringgit: number) => Math.round(ringgit * 100);

export const DEMO_MAX_HOUSES = 500;

// The demo's three months: recorded two back, closed one back, open now.
// Computed from the 1st of each month (Date.UTC) so the 29th-31st never
// skip or repeat a month, in Malaysia time (UTC+8) since the server runs
// in UTC.
export function demoMonths(now: Date = new Date()): string[] {
  // Malaysia time: shift by 8 hours, then read the calendar month.
  const my = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const y = my.getUTCFullYear();
  const m = my.getUTCMonth(); // 0-based
  const fmt = (year: number, month: number) =>
    `${year}-${String(month + 1).padStart(2, "0")}`;
  const monthAt = (k: number) => {
    // k months back from the current month, anchored on the 1st.
    const d = new Date(Date.UTC(y, m - k, 1));
    return fmt(d.getUTCFullYear(), d.getUTCMonth());
  };
  // Recorded: two back. Closed: one back. Open: current.
  return [monthAt(2), monthAt(1), monthAt(0)];
}

export async function createDemoHouse(): Promise<{
  houseId: string;
  sessionToken: string;
}> {
  const prisma = getPrisma();

  // Housekeeping: delete expired demos, then enforce the cap by deleting
  // the oldest.
  await prisma.house.deleteMany({
    where: { is_demo: true, expires_at: { lt: new Date() } },
  });
  const demoCount = await prisma.house.count({ where: { is_demo: true } });
  if (demoCount >= DEMO_MAX_HOUSES) {
    const oldest = await prisma.house.findFirst({
      where: { is_demo: true },
      orderBy: { created_at: "asc" },
      select: { id: true },
    });
    if (oldest) {
      await prisma.house.delete({ where: { id: oldest.id } });
    }
  }

  const linkToken = generateToken();
  const recoveryCode = generateToken();
  const [recordedMonth, closedMonth, openMonth] = demoMonths();

  const house = await prisma.house.create({
    data: {
      name: "Demo House",
      link_hash: hashToken(linkToken),
      recovery_hash: hashToken(recoveryCode),
      rounding: "exact",
      is_demo: true,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });
  const houseId = house.id;

  // Invented people (5.7 shape: Master AC x2, Regular x2, Single).
  const people: Record<string, string> = {};
  for (const name of ["Aina", "Ben", "Chong", "Divya", "Ezra"]) {
    people[name] = (await createPerson(houseId, { nickname: name })).id;
  }
  const places = {
    master: await createPlace(houseId, { label: "Master room", hasAc: true }),
    regular: await createPlace(houseId, { label: "Regular room", hasAc: false }),
    single: await createPlace(houseId, { label: "Single room", hasAc: false }),
  };

  const occupancyFrom = beforeLastSafe(recordedMonth);
  for (const [name, place] of [
    ["Aina", places.master],
    ["Ben", places.master],
    ["Chong", places.regular],
    ["Divya", places.regular],
    ["Ezra", places.single],
  ] as const) {
    await setOccupancy(houseId, {
      personId: people[name],
      placeId: place.id,
      fromMonth: occupancyFrom,
    });
  }

  await setAdjustment(houseId, {
    placeId: places.master.id,
    amountSen: RM(20),
    fromMonth: occupancyFrom,
  });
  await setAdjustment(houseId, {
    placeId: places.single.id,
    amountSen: RM(-10),
    fromMonth: occupancyFrom,
  });

  const all = Object.values(people);

  // Closed month: full T9-style month, closed via the real closeMonth.
  await createBill(houseId, {
    month: closedMonth,
    type: "rent",
    label: "Rent",
    amountSen: RM(1000),
    method: "adjusted",
    memberIds: all,
    config: {},
  });
  await createBill(houseId, {
    month: closedMonth,
    type: "electricity",
    label: "Electricity",
    amountSen: RM(150),
    method: "pools",
    memberIds: all,
    config: { sharedBp: 4000, acBp: 3000, nonacBp: 3000 },
  });
  await createBill(houseId, {
    month: closedMonth,
    type: "water",
    label: "Water",
    amountSen: RM(63.01),
    method: "equal",
    memberIds: all,
    config: {},
  });
  await createBill(houseId, {
    month: closedMonth,
    type: "groceries",
    label: "Groceries",
    amountSen: RM(50),
    method: "equal",
    memberIds: [people.Aina, people.Ben, people.Ezra],
    config: {},
  });
  await createBill(houseId, {
    month: closedMonth,
    type: "wifi",
    label: "Wifi",
    amountSen: RM(120),
    method: "equal",
    memberIds: all,
    config: {},
  });
  await createFee(houseId, {
    personId: people.Chong,
    label: "New-tenant fee",
    amountSen: RM(20),
    fromMonth: closedMonth,
  });
  // The manager session first, so seed payments can reference it.
  const managerSessionId = (
    await prisma.session.create({
      data: {
        house_id: houseId,
        token_hash: "demo-" + generateToken(),
        is_manager: true,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    })
  ).id;

  // Mark everyone paid their exact due in the closed month, via the report.
  const { getMonthReport } = await import("./report");
  const reportBefore = await getMonthReport(houseId, closedMonth, null, true);
  for (const person of reportBefore.people) {
    await prisma.payment.create({
      data: {
        house_id: houseId,
        month: closedMonth,
        person_id: person.personId,
        amount_sen: person.dueSen,
        marked_by_session: managerSessionId,
      },
    });
  }
  // A closed swap round on the closed month: everyone picked their own.
  const round = await openSwapRound(houseId, closedMonth, []);
  for (const [name, place] of [
    ["Aina", places.master],
    ["Ben", places.master],
    ["Chong", places.regular],
    ["Divya", places.regular],
    ["Ezra", places.single],
  ] as const) {
    await saveChoice(houseId, round.id, people[name], place.id);
  }
  await closeSwapRound(houseId, round.id);

  await closeMonth(houseId, managerSessionId, closedMonth);

  // Open month: an open bill set, partially paid.
  await createBill(houseId, {
    month: openMonth,
    type: "rent",
    label: "Rent",
    amountSen: RM(1300),
    method: "adjusted",
    memberIds: all,
    config: {},
  });
  await createBill(houseId, {
    month: openMonth,
    type: "electricity",
    label: "Electricity",
    amountSen: RM(150),
    method: "pools",
    memberIds: all,
    config: { sharedBp: 4500, acBp: 2000, nonacBp: 3500 },
  });
  await createBill(houseId, {
    month: openMonth,
    type: "water",
    label: "Water",
    amountSen: RM(65.4),
    method: "equal",
    memberIds: all,
    config: {},
  });

  // One person has paid the open month, so the dashboard's collection
  // progress and unpaid list have something real to show.
  const { getMonthReport: getOpenReport } = await import("./report");
  const openReport = await getOpenReport(houseId, openMonth, null, true);
  const benDue = openReport.people.find((p) => p.personId === people.Ben);
  if (benDue) {
    await prisma.payment.create({
      data: {
        house_id: houseId,
        month: openMonth,
        person_id: people.Ben,
        amount_sen: benDue.dueSen,
        marked_by_session: managerSessionId,
      },
    });
  }

  // An open swap round on the open month (round 2): two of five have
  // answered, so the dashboard's swap status is live for both views.
  const openRound = await openSwapRound(houseId, openMonth, []);
  await saveChoice(houseId, openRound.id, people.Aina, places.master.id);
  await saveChoice(houseId, openRound.id, people.Ben, places.regular.id);

  // Recorded month: typed-in totals only, no shares (a bit incomplete to
  // show the "Incomplete record" state; bills and two payments typed in).
  await prisma.house_month.create({
    data: {
      house_id: houseId,
      month: recordedMonth,
      source: "recorded",
      status: "open",
      complete: false,
      report: { billsTotalSen: RM(500), payments: { Aina: RM(100) } } as unknown as object,
    },
  });

  // The demo session: manager view by default.
  const sessionToken = generateToken();
  await prisma.session.create({
    data: {
      house_id: houseId,
      token_hash: hashToken(sessionToken),
      is_manager: true,
      person_id: people.Aina,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return { houseId, sessionToken };
}

function beforeLastSafe(month: string): string {
  // Occupancy starts at or before the earliest demo month.
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// View-as: set the demo session's viewed person (demo houses only). The
// session row keeps the manager's own person_id; readSession swaps in the
// viewed person as a non-manager while view_as is set. personId null
// clears it ("Back to manager").
export async function demoViewAs(sessionId: string, personId: string | null): Promise<void> {
  const prisma = getPrisma();
  const session = await prisma.session.findUnique({ where: { id: sessionId } });
  if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");

  const house = await prisma.house.findUnique({ where: { id: session.house_id } });
  if (!house?.is_demo) {
    // Only demo houses allow view-as. Never for a real house.
    throw new ApiError(403, "FORBIDDEN", "Only demo houses can view as someone else");
  }

  if (personId === null) {
    // Back to manager.
    await prisma.session.update({
      where: { id: sessionId },
      data: { view_as: null },
    });
    return;
  }

  const person = await prisma.person.findFirst({
    where: { id: personId, house_id: session.house_id },
    select: { id: true },
  });
  if (!person) throw new ApiError(404, "NOT_FOUND", "Person not found");
  // The manager's own name is not a view target: the banner only offers
  // "Back to manager" when the viewed person differs, so accepting it
  // would strand the session as a non-manager with no way back.
  if (session.is_manager && personId === session.person_id) {
    throw new ApiError(400, "INVALID", "Already viewing as yourself");
  }

  await prisma.session.update({
    where: { id: sessionId },
    data: { view_as: personId },
  });
}

// Leave the demo: revokes this session. The row stays (payments and audit
// events point at it, and Postgres will not delete a referenced session),
// but expires_at in the past makes readSession treat it as gone. The demo
// house itself is never deleted here; it expires on its own. Refused for
// non-demo houses.
export async function demoLeave(sessionId: string): Promise<void> {
  const prisma = getPrisma();
  const session = await prisma.session.findUnique({ where: { id: sessionId } });
  if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");

  const house = await prisma.house.findUnique({
    where: { id: session.house_id },
    select: { is_demo: true },
  });
  if (!house?.is_demo) {
    throw new ApiError(403, "FORBIDDEN", "Only demo sessions can leave the demo");
  }

  await prisma.session.update({
    where: { id: sessionId },
    data: { expires_at: new Date(0), person_id: null, view_as: null },
  });
}

export async function isDemoHouse(houseId: string): Promise<boolean> {
  const prisma = getPrisma();
  const house = await prisma.house.findUnique({
    where: { id: houseId },
    select: { is_demo: true },
  });
  return house?.is_demo ?? false;
}
