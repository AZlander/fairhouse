// Dashboard service for /house: everything the house home screen needs,
// in one view. This is composition only — every amount comes from the
// report service (5.5), my-history (5.8) and the swap view (5.6), which
// own the money maths and the 5.8 visibility rules. Nothing here adds,
// splits or rounds money.
import { getPrisma } from "./db";
import { getMonthReport, type MonthReportView } from "./report";
import { getMyHistory } from "./history";
import { getSwapRoundView, hasOpenRound, type SwapRoundView } from "./swap";

export type HouseView = {
  month: string;
  // Month status from the house_month row (closed months are read-only).
  status: "open" | "closed";
  manager: boolean;
  // --- Housemate view ---
  mine: {
    personId: string;
    nickname: string;
    dueSen: number;
    paidSen: number;
    balanceSen: number;
    status: "nothing" | "paid" | "part" | "unpaid" | "over";
    feeLines: Array<{ label: string; amountSen: number }>;
    shares: MonthReportView["people"][number]["shares"];
  } | null;
  myHistory: Array<{ month: string; label: string; dueSen: number | null; paidSen: number | null }>;
  // --- Manager view ---
  collectedSen: number | null;
  chargedSen: number | null;
  paidCount: number | null;
  peopleCount: number | null;
  unpaid: Array<{ personId: string; nickname: string; balanceSen: number }>;
  billsCount: number | null;
  billsTotalSen: number | null;
  // Structured so the page can link each warning to its fix: the
  // no-rent warning goes to "Add a rent bill", the no-room one to Settings.
  setupWarnings: Array<{ kind: "no-room" | "no-rent"; text: string }>;
  swap: {
    openRoundId: string | null;
    open: SwapRoundView | null;
    closed: SwapRoundView | null;
    answered: number;
    eligible: number;
  };
};

// Set membership only: which people have an occupancy covering this
// month, and whether the month has a rent bill. No money maths.
async function setupWarningsFor(
  prisma: ReturnType<typeof getPrisma>,
  houseId: string,
  month: string
): Promise<Array<{ kind: "no-room" | "no-rent"; text: string }>> {
  const warnings: Array<{ kind: "no-room" | "no-rent"; text: string }> = [];

  const people = await prisma.person.findMany({
    where: { house_id: houseId, active: true },
    orderBy: { sort: "asc" },
    select: { id: true, nickname: true },
  });
  const occupancies = await prisma.occupancy.findMany({
    where: {
      house_id: houseId,
      from_month: { lte: month },
      OR: [{ to_month: null }, { to_month: { gte: month } }],
    },
    select: { person_id: true },
  });
  const withRoom = new Set(occupancies.map((o) => o.person_id));
  const roomless = people.filter((p) => !withRoom.has(p.id));
  if (roomless.length > 0) {
    warnings.push({
      kind: "no-room",
      text: `${roomless.map((p) => p.nickname).join(", ")} ${
        roomless.length === 1 ? "has" : "have"
      } no room this month`,
    });
  }

  const hasRent = await prisma.bill.findFirst({
    where: { house_id: houseId, month, type: "rent" },
    select: { id: true },
  });
  if (!hasRent) {
    warnings.push({ kind: "no-rent", text: "No rent bill this month" });
  }

  return warnings;
}

// Status for the home screen's "My total" pill. Negative balance means
// the person paid more than they were charged — shown, not folded into
// "paid". Order matters: "over" is checked before "paid".
export function mineStatus(
  dueSen: number,
  paidSen: number,
  balanceSen: number
): "nothing" | "paid" | "part" | "unpaid" | "over" {
  if (dueSen === 0) return "nothing";
  if (balanceSen < 0) return "over";
  if (balanceSen === 0) return "paid";
  return paidSen > 0 ? "part" : "unpaid";
}

export async function getHouseView(
  houseId: string,
  month: string,
  viewerPersonId: string | null,
  isManager: boolean
): Promise<HouseView> {
  const prisma = getPrisma();

  // The report service owns all money and the 5.8 visibility rules.
  const report = await getMonthReport(houseId, month, viewerPersonId, isManager);

  // My history comes from the history service (5.8); the dashboard shows
  // the last 3 months. The service returns latest first.
  const myHistoryAll = viewerPersonId
    ? await getMyHistory(houseId, viewerPersonId)
    : [];
  const myHistory = myHistoryAll.slice(0, 3);

  // My section, if the viewer is a named person the report can see.
  const mineRow = viewerPersonId
    ? report.people.find((p) => p.personId === viewerPersonId)
    : undefined;
  const mine =
    mineRow && mineRow.visible
      ? {
          personId: mineRow.personId,
          nickname: mineRow.nickname,
          dueSen: mineRow.dueSen,
          paidSen: mineRow.paidSen,
          balanceSen: mineRow.balanceSen,
          status: mineStatus(
            mineRow.dueSen,
            mineRow.paidSen,
            mineRow.balanceSen
          ),
          feeLines: mineRow.feeLines,
          shares: mineRow.shares,
        }
      : null;

  // Manager view: collected of charged, paid count, unpaid people with
  // their balances, this month's bills, setup warnings. Recorded months
  // carry no shares, so the money sections stay off for them.
  const houseMonthFull = await prisma.house_month.findFirst({
    where: { house_id: houseId, month },
    select: { source: true, status: true },
  });
  const recorded = houseMonthFull?.source === "recorded";

  let collectedSen: number | null = null;
  let chargedSen: number | null = null;
  let paidCount: number | null = null;
  let peopleCount: number | null = null;
  let unpaid: Array<{ personId: string; nickname: string; balanceSen: number }> = [];
  let billsCount: number | null = null;
  let billsTotalSen: number | null = null;
  let setupWarnings: Array<{ kind: "no-room" | "no-rent"; text: string }> = [];

  if (isManager) {
    const nick = new Map(report.people.map((p) => [p.personId, p.nickname]));
    unpaid = report.people
      .filter((p) => p.balanceSen > 0)
      .map((p) => ({
        personId: p.personId,
        nickname: nick.get(p.personId) ?? p.nickname,
        balanceSen: p.balanceSen,
      }));
    if (!recorded) {
      collectedSen = report.house.collectedSen;
      chargedSen = report.house.sharesTotalSen + report.house.feesTotalSen;
      paidCount = report.people.filter((p) => p.balanceSen <= 0 && p.dueSen > 0).length;
      peopleCount = report.people.filter((p) => p.dueSen > 0).length;
      const billRows = await prisma.bill.findMany({
        where: { house_id: houseId, month },
        select: { amount_sen: true },
      });
      billsCount = billRows.length;
      billsTotalSen = billRows.reduce((s, b) => s + b.amount_sen, 0);
      setupWarnings = await setupWarningsFor(prisma, houseId, month);
    }
  }

  // Swap status: the open round (housemates: "give your answer") and the
  // latest closed round, plus answered counts. The swap service owns the
  // counts and the 5.6/5.8 "counts only" rule.
  const openRoundId = await hasOpenRound(houseId, month);
  let open: SwapRoundView | null = null;
  if (openRoundId) {
    open = await getSwapRoundView(houseId, openRoundId, viewerPersonId);
  }
  const rounds = await prisma.swap_round.findMany({
    where: { house_id: houseId, month, status: "closed" },
    orderBy: { number: "desc" },
    select: { id: true },
  });
  const closed = rounds[0]
    ? await getSwapRoundView(houseId, rounds[0].id, viewerPersonId)
    : null;

  const answered = open?.answered ?? closed?.answered ?? 0;
  const eligible = open?.eligible ?? closed?.eligible ?? 0;

  return {
    month,
    status: report.status,
    manager: isManager,
    mine,
    myHistory,
    collectedSen,
    chargedSen,
    paidCount,
    peopleCount,
    unpaid,
    billsCount,
    billsTotalSen,
    setupWarnings,
    swap: { openRoundId, open, closed, answered, eligible },
  };
}
