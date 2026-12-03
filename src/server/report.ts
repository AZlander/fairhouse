// Month report service (section 5.5). The report is built by src/engine's
// buildReport from STORED bill_share amounts and lines; this service loads
// rows and enforces who-see-what (5.8). Closed months read from the frozen
// copy. No money maths here.
import { z } from "zod";
import { getPrisma } from "./db";
import { ApiError } from "./api";
import { buildReport, type StoredShare } from "@/engine/report";
import type { Line, Rounding } from "@/engine/types";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const monthParam = monthSchema;

// A fee is active in a month when from_month <= month and (to_month is
// null or to_month >= month).
function feeActive(from: string, to: string | null, month: string): boolean {
  return from <= month && (to === null || to >= month);
}

export type MonthReportView = {
  month: string;
  status: "open" | "closed";
  closedAt: string | null;
  reopenedAt: string | null;
  people: Array<{
    personId: string;
    nickname: string;
    dueSen: number;
    paidSen: number;
    balanceSen: number;
    feeLines: Array<{ label: string; amountSen: number }>;
    shares: Array<{
      billLabel: string;
      billType: string;
      amountSen: number;
      why: string[];
    }>;
    visible: boolean;
  }>;
  house: {
    billsTotalSen: number;
    sharesTotalSen: number;
    feesTotalSen: number;
    surplusSen: number;
    collectedSen: number;
  };
  manager: boolean;
  unpaid: string[]; // nicknames, manager only
  payments: Array<{ id: string; personId: string; nickname: string; amountSen: number }>; // manager only, open months
};

export async function getMonthReport(
  houseId: string,
  month: string,
  viewerPersonId: string | null,
  isManager: boolean
): Promise<MonthReportView> {
  const prisma = getPrisma();

  const houseMonth = await prisma.house_month.findFirst({
    where: { house_id: houseId, month },
  });

  const people = await prisma.person.findMany({
    where: { house_id: houseId },
    orderBy: { sort: "asc" },
    select: { id: true, nickname: true, sort: true, active: true },
  });
  const nicknames: Record<string, string> = {};
  for (const p of people) nicknames[p.id] = p.nickname;

  // Does the viewer have an occupancy in this month?
  let viewerHasOccupancy = false;
  if (viewerPersonId) {
    viewerHasOccupancy = await prisma.occupancy.findFirst({
      where: {
        house_id: houseId,
        person_id: viewerPersonId,
        from_month: { lte: month },
        OR: [{ to_month: null }, { to_month: { gte: month } }],
      },
      select: { id: true },
    }).then((r) => r !== null);
  }

  // Individual amounts: manager always; others only with an occupancy
  // (5.8). House totals are always visible.
  const canSeeIndividual = isManager || viewerHasOccupancy;

  if (houseMonth?.status === "closed" && houseMonth.report) {
    // Closed months read from the frozen copy. Never recalculated.
    const frozen = JSON.parse(
      JSON.stringify(houseMonth.report)
    ) as MonthReportView;
    return redact(frozen, canSeeIndividual, isManager);
  }

  // Open month: load stored shares, fees and payments; build via engine.
  // A reopened month carries its note ("Reopened on <date>").
  const reopenedNote = houseMonth?.note ?? null;
  const bills = await prisma.bill.findMany({
    where: { house_id: houseId, month },
    orderBy: { created_at: "asc" },
    include: { shares: true },
  });

  const feeRows = await prisma.fee.findMany({ where: { house_id: houseId } });
  const activeFees = feeRows.filter((f) =>
    feeActive(f.from_month, f.to_month, month)
  );

  const payments = await prisma.payment.findMany({
    where: { house_id: houseId, month },
  });

  const house = await prisma.house.findUnique({
    where: { id: houseId },
    select: { rounding: true },
  });
  const rounding = (house?.rounding === "up5" ? "up5" : "exact") as Rounding;

  // Surplus per bill was computed at save time; it is not stored per bill,
  // so we re-derive it as (sum of shares - bill) for up5 only. This is a
  // subtraction of stored numbers, not a recompute of shares.
  let surplusSen = 0;
  const storedShares: StoredShare[] = [];
  for (const bill of bills) {
    for (const share of bill.shares) {
      storedShares.push({
        billId: bill.id,
        billLabel: bill.label,
        billType: bill.type,
        personId: share.person_id,
        amountSen: share.amount_sen,
        lines: share.lines as unknown as Line[],
      });
    }
    if (rounding === "up5") {
      surplusSen +=
        bill.shares.reduce((s, x) => s + x.amount_sen, 0) - bill.amount_sen;
    }
  }

  const report = buildReport(
    {
      bills: bills.map((b) => ({
        amountSen: b.amount_sen,
      })) as never, // buildReport only sums amountSen from bills
      fees: activeFees.map((f) => ({
        personId: f.person_id,
        label: f.label,
        amountSen: f.amount_sen,
      })),
      payments: payments.map((p) => ({
        personId: p.person_id,
        amountSen: p.amount_sen,
      })),
      rounding,
    },
    {
      people: people.map((p) => ({ id: p.id, sort: p.sort })),
      storedShares,
      surplusSen,
    }
  );

  if (!report.ok) {
    throw new ApiError(404, "NOT_FOUND", "The report could not be built");
  }

  // Place labels for the "Why?" lines.
  const placeRows = await prisma.place.findMany({
    where: { house_id: houseId },
    select: { id: true, label: true },
  });
  const labels: Record<string, string> = {};
  for (const p of placeRows) labels[p.id] = p.label;
  const { formatLines } = await import("@/engine/format");

  // Per-bill share detail from stored rows.
  const sharesByPerson = new Map<
    string,
    Array<{ billLabel: string; billType: string; amountSen: number; why: string[] }>
  >();
  for (const bill of bills) {
    for (const share of bill.shares) {
      const list = sharesByPerson.get(share.person_id) ?? [];
      list.push({
        billLabel: bill.label,
        billType: bill.type,
        amountSen: share.amount_sen,
        why: formatLines(share.lines as unknown as Line[], labels),
      });
      sharesByPerson.set(share.person_id, list);
    }
  }

  const view: MonthReportView = {
    month,
    status: "open",
    closedAt: null,
    reopenedAt: reopenedNote,
    people: report.people.map((p) => ({
      personId: p.personId,
      nickname: nicknames[p.personId] ?? p.personId,
      dueSen: p.dueSen,
      paidSen: p.paidSen,
      balanceSen: p.balanceSen,
      feeLines: p.feeLines,
      shares: sharesByPerson.get(p.personId) ?? [],
      visible: true,
    })),
    house: report.house,
    manager: isManager,
    unpaid: report.people
      .filter((p) => p.balanceSen > 0)
      .map((p) => nicknames[p.personId] ?? p.personId),
    payments: payments.map((p) => ({
      id: p.id,
      personId: p.person_id,
      nickname: nicknames[p.person_id] ?? p.person_id,
      amountSen: p.amount_sen,
    })),
  };

  return redact(view, canSeeIndividual, isManager);
}

// 5.8: house totals for everyone; individual amounts only when allowed.
function redact(
  view: MonthReportView,
  canSeeIndividual: boolean,
  isManager: boolean
): MonthReportView {
  if (canSeeIndividual && isManager) return view;
  return {
    ...view,
    manager: isManager,
    unpaid: isManager ? view.unpaid : [],
    people: view.people.map((p) => {
      if (canSeeIndividual) return { ...p, visible: true };
      // Mask individual amounts; keep the person list (nicknames are
      // already visible on the claim page).
      return {
        ...p,
        dueSen: 0,
        paidSen: 0,
        balanceSen: 0,
        feeLines: [],
        shares: [],
        visible: false,
      };
    }),
  };
}

// My total for a month (the /house hero number).
export async function getMyMonthTotal(
  houseId: string,
  month: string,
  personId: string
): Promise<{ dueSen: number; paidSen: number; balanceSen: number } | null> {
  const view = await getMonthReport(houseId, month, personId, false);
  const mine = view.people.find((p) => p.personId === personId);
  if (!mine || !mine.visible) return null;
  return {
    dueSen: mine.dueSen,
    paidSen: mine.paidSen,
    balanceSen: mine.balanceSen,
  };
}
