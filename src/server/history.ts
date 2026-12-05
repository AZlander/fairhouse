// History service (section 5.8). The history page lists each month with
// bills total, collected, paid count and its label. Recorded months are
// typed-in totals saved a bit at a time; until complete, no over or short
// figure is shown. My history: one person's due and paid per month;
// recorded months show paid only.
import { z } from "zod";
import { getPrisma } from "./db";
import { ApiError } from "./api";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const recordedMonthInput = z.object({
  month: monthSchema,
  billsTotalSen: z.number().int().min(0).max(1_000_000_000),
  payments: z.record(z.string(), z.number().int().min(0).max(1_000_000_000)),
});

export const recordedMonthPatch = z.object({
  note: z.string().max(500).optional(),
  complete: z.boolean().optional(),
  billsTotalSen: z.number().int().min(0).max(1_000_000_000).optional(),
  payments: z.record(z.string(), z.number().int().min(0).max(1_000_000_000)).optional(),
});

type MonthListItem = {
  month: string;
  label: "Open, may change" | "Closed" | "Recorded before FairHouse" | "Incomplete record";
  billsTotalSen: number;
  collectedSen: number;
  paidCount: number;
  peopleCount: number;
  complete: boolean | null;
};

export async function listMonths(houseId: string): Promise<MonthListItem[]> {
  const prisma = getPrisma();

  const houseMonths = await prisma.house_month.findMany({
    where: { house_id: houseId },
    orderBy: { month: "desc" },
  });
  const bills = await prisma.bill.groupBy({
    by: ["month"],
    where: { house_id: houseId },
    _sum: { amount_sen: true },
  });
  const payments = await prisma.payment.findMany({ where: { house_id: houseId } });
  const peopleCount = await prisma.person.count({
    where: { house_id: houseId, active: true },
  });

  const billTotal = new Map(bills.map((b) => [b.month, b._sum.amount_sen ?? 0]));
  const payByMonth = new Map<string, number>();
  const payCountByMonth = new Map<string, Set<string>>();
  for (const p of payments) {
    payByMonth.set(p.month, (payByMonth.get(p.month) ?? 0) + p.amount_sen);
    const set = payCountByMonth.get(p.month) ?? new Set<string>();
    set.add(p.person_id);
    payCountByMonth.set(p.month, set);
  }

  // Months that exist: house_month rows plus any month with bills.
  const months = new Set<string>([
    ...houseMonths.map((hm) => hm.month),
    ...billTotal.keys(),
  ]);

  const out: MonthListItem[] = [];
  for (const month of months) {
    const hm = houseMonths.find((h) => h.month === month);
    let billsTotalSen: number;
    let collectedSen: number;
    let paidCount: number;

    if (hm?.source === "recorded") {
      // Recorded: totals from the stored record, not from bill rows.
      const record = (hm.report ?? {}) as {
        billsTotalSen?: number;
        payments?: Record<string, number>;
      };
      billsTotalSen = record.billsTotalSen ?? 0;
      const pays = record.payments ?? {};
      collectedSen = Object.values(pays).reduce((s, v) => s + v, 0);
      paidCount = Object.keys(pays).length;
    } else {
      billsTotalSen = billTotal.get(month) ?? 0;
      collectedSen = payByMonth.get(month) ?? 0;
      paidCount = payCountByMonth.get(month)?.size ?? 0;
    }

    let label: MonthListItem["label"];
    if (hm?.source === "recorded") {
      label = hm.complete ? "Recorded before FairHouse" : "Incomplete record";
    } else if (hm?.status === "closed") {
      label = "Closed";
    } else {
      label = "Open, may change";
    }

    out.push({
      month,
      label,
      billsTotalSen,
      collectedSen,
      paidCount,
      peopleCount,
      complete: hm?.source === "recorded" ? (hm.complete ?? false) : null,
    });
  }

  // Latest first.
  out.sort((a, b) => b.month.localeCompare(a.month));
  return out;
}

// Detail of a recorded month (5.8): bill totals and what people actually
// paid. No shares, no "Why do I pay this?". Until complete, hide any over
// or short figure.
export type RecordedMonthView = {
  month: string;
  source: "recorded";
  complete: boolean;
  note: string | null;
  billsTotalSen: number;
  payments: Array<{ personId: string; nickname: string; amountSen: number }>;
  overShortSen: number | null; // only when complete
};

export async function getRecordedMonth(
  houseId: string,
  month: string,
  canSeeIndividual: boolean
): Promise<RecordedMonthView> {
  const prisma = getPrisma();
  const hm = await prisma.house_month.findFirst({
    where: { house_id: houseId, month, source: "recorded" },
  });
  if (!hm) throw new ApiError(404, "NOT_FOUND", "Month not found");

  const people = await prisma.person.findMany({
    where: { house_id: houseId },
    orderBy: { sort: "asc" },
    select: { id: true, nickname: true },
  });

  const record = (hm.report ?? {}) as {
    billsTotalSen?: number;
    payments?: Record<string, number>;
  };
  const pays = record.payments ?? {};

  const payments = canSeeIndividual
    ? Object.entries(pays).map(([personId, amountSen]) => ({
        personId,
        nickname: people.find((p) => p.id === personId)?.nickname ?? personId,
        amountSen,
      }))
    : [];

  const collected = Object.values(pays).reduce((s, v) => s + v, 0);

  return {
    month,
    source: "recorded",
    complete: hm.complete ?? false,
    note: hm.note,
    billsTotalSen: record.billsTotalSen ?? 0,
    payments,
    // Only when complete: the over or short figure. Never before.
    overShortSen: hm.complete
      ? collected - (record.billsTotalSen ?? 0)
      : null,
  };
}

// Create a recorded month (manager): typed-in totals, saved a bit at a
// time. Amounts only.
export async function createRecordedMonth(
  houseId: string,
  sessionId: string,
  input: z.infer<typeof recordedMonthInput>
) {
  const prisma = getPrisma();

  const existing = await prisma.house_month.findFirst({
    where: { house_id: houseId, month: input.month },
  });
  if (existing) {
    throw new ApiError(409, "EXISTS", "That month already exists");
  }

  // Payments must be for people in this house.
  const people = await prisma.person.findMany({
    where: { house_id: houseId },
    select: { id: true },
  });
  const ids = new Set(people.map((p) => p.id));
  for (const personId of Object.keys(input.payments)) {
    if (!ids.has(personId)) {
      throw new ApiError(404, "NOT_FOUND", "Person not found");
    }
  }

  return prisma.house_month.create({
    data: {
      house_id: houseId,
      month: input.month,
      source: "recorded",
      status: "open",
      complete: false,
      report: {
        billsTotalSen: input.billsTotalSen,
        payments: input.payments,
      } as unknown as object,
    },
  });
}

// Update a recorded month: more payments, totals, note, complete flag.
export async function updateRecordedMonth(
  houseId: string,
  month: string,
  input: z.infer<typeof recordedMonthPatch>
) {
  const prisma = getPrisma();
  const hm = await prisma.house_month.findFirst({
    where: { house_id: houseId, month, source: "recorded" },
  });
  if (!hm) throw new ApiError(404, "NOT_FOUND", "Month not found");

  const record = (hm.report ?? {}) as {
    billsTotalSen?: number;
    payments?: Record<string, number>;
  };

  const nextRecord: Record<string, unknown> = {
    billsTotalSen: input.billsTotalSen ?? record.billsTotalSen ?? 0,
    payments: input.payments ?? record.payments ?? {},
  };

  await prisma.house_month.update({
    where: { id: hm.id },
    data: {
      complete: input.complete ?? hm.complete,
      note: input.note ?? hm.note,
      report: nextRecord as object,
    },
  });
}

// My history: one person's due and paid per month. Recorded months show
// paid only. Individual amounts only for months they have an occupancy.
// Due follows 5.5: shares plus this person's active fees, the same
// figure the report and the /house dashboard show. A CLOSED month takes
// its due from the month's frozen report (house_month.report), like the
// report does: deleting a fee later, or adding one with an old
// from_month, must not rewrite a closed month's history.
export async function getMyHistory(houseId: string, personId: string) {
  const prisma = getPrisma();

  const occupancies = await prisma.occupancy.findMany({
    where: { house_id: houseId, person_id: personId },
  });
  const monthVisible = (month: string) =>
    occupancies.some(
      (o) => o.from_month <= month && (o.to_month === null || o.to_month >= month)
    );

  const houseMonths = await prisma.house_month.findMany({
    where: { house_id: houseId },
  });
  const bills = await prisma.bill.findMany({
    where: { house_id: houseId },
    include: { shares: { where: { person_id: personId } } },
  });
  const payments = await prisma.payment.findMany({
    where: { house_id: houseId, person_id: personId },
  });
  const fees = await prisma.fee.findMany({
    where: { house_id: houseId, person_id: personId },
  });
  // Fee active in a month: from_month <= month and, if set, to_month >= month.
  const feeActive = (from: string, to: string | null, month: string) =>
    from <= month && (to === null || to >= month);

  const months = new Set<string>([
    ...houseMonths.map((h) => h.month),
    ...bills.map((b) => b.month),
  ]);

  const out: Array<{
    month: string;
    label: string;
    dueSen: number | null;
    paidSen: number | null;
  }> = [];
  for (const month of months) {
    const hm = houseMonths.find((h) => h.month === month);
    const visible = monthVisible(month);
    if (!visible) continue; // house totals only months are not in my history

    if (hm?.source === "recorded") {
      // Recorded months show paid only.
      const record = (hm.report ?? {}) as { payments?: Record<string, number> };
      out.push({
        month,
        label: hm.complete ? "Recorded before FairHouse" : "Incomplete record",
        dueSen: null,
        paidSen: record.payments?.[personId] ?? 0,
      });
      continue;
    }

    if (hm?.status === "closed" && hm.report) {
      // Closed month: due and paid from the frozen copy, never from the
      // live fees or payment rows (which keep moving). A person missing
      // from the copy (added after closing) has no due there; fall
      // through to the live figures.
      const frozen = hm.report as {
        people?: Array<{ personId?: string; dueSen?: number; paidSen?: number }>;
      };
      const mine = frozen.people?.find((p) => p.personId === personId);
      if (mine) {
        out.push({
          month,
          label: "Closed",
          dueSen: mine.dueSen ?? 0,
          paidSen: mine.paidSen ?? 0,
        });
        continue;
      }
    }

    const shareSen = bills
      .filter((b) => b.month === month)
      .reduce((s, b) => s + (b.shares[0]?.amount_sen ?? 0), 0);
    const feeSen = fees
      .filter((f) => feeActive(f.from_month, f.to_month, month))
      .reduce((s, f) => s + f.amount_sen, 0);
    const paidSen = payments
      .filter((p) => p.month === month)
      .reduce((s, p) => s + p.amount_sen, 0);

    out.push({
      month,
      label: hm?.status === "closed" ? "Closed" : "Open, may change",
      dueSen: shareSen + feeSen,
      paidSen,
    });
  }

  out.sort((a, b) => b.month.localeCompare(a.month));
  return out;
}
