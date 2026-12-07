import { z } from "zod";

// Bills service: CRUD and preview. Every split goes through src/engine;
// no share is computed anywhere else. A bill and its shares are written
// in one transaction. PATCH checks version and returns 409 when stale.
import { getPrisma } from "./db";
import { ApiError } from "./api";
import { splitBill } from "@/engine/split";
import { assertMonthOpen } from "./months";
import type { Bill, Member, Place, Rounding, Person } from "@/engine/types";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const billTypes = ["rent", "electricity", "water", "wifi", "groceries", "other"] as const;
const methods = ["equal", "adjusted", "pools", "gap", "percent", "custom"] as const;

export const billInput = z.object({
  month: monthSchema,
  type: z.enum(billTypes),
  label: z.string().trim().min(1).max(60),
  amountSen: z.number().int().positive().max(1_000_000_000),
  method: z.enum(methods),
  memberIds: z.array(z.string().min(1)).min(1),
  config: z.record(z.string(), z.unknown()),
});

export type BillInput = z.infer<typeof billInput>;

// Context needed to run the engine: members with places, house rounding.
export async function buildEngineContext(houseId: string, input: BillInput) {
  const prisma = getPrisma();

  const [peopleRows, placeRows, house, adjRows, occupancies] = await Promise.all([
    prisma.person.findMany({ where: { house_id: houseId }, orderBy: { sort: "asc" } }),
    prisma.place.findMany({ where: { house_id: houseId } }),
    prisma.house.findUnique({ where: { id: houseId }, select: { rounding: true } }),
    prisma.rent_adjustment.findMany({ where: { house_id: houseId } }),
    prisma.occupancy.findMany({
      where: { house_id: houseId, person_id: { in: input.memberIds } },
    }),
  ]);

  const people: Person[] = peopleRows.map((p) => ({ id: p.id, sort: p.sort }));
  const places: Place[] = placeRows.map((p) => ({ id: p.id, hasAc: p.has_ac, sort: p.sort }));
  const rounding = (house?.rounding === "up5" ? "up5" : "exact") as Rounding;

  const members: Member[] = input.memberIds.map((personId) => {
    const occ = occupancies.find(
      (o) =>
        o.person_id === personId &&
        o.from_month <= input.month &&
        (o.to_month === null || o.to_month >= input.month)
    );
    if (!occ) {
      const nickname = peopleRows.find((p) => p.id === personId)?.nickname ?? "Someone";
      throw new ApiError(400, "NO_PLACE", `${nickname} has no place in ${input.month}. Set who lives where first.`);
    }
    return { personId, placeId: occ.place_id };
  });

  const nicknames: Record<string, string> = {};
  for (const p of peopleRows) nicknames[p.id] = p.nickname;

  const bill: Bill = {
    amountSen: input.amountSen,
    type: input.type,
    method: input.method,
    config: buildEngineConfig(input, members, adjRows),
    members,
  };

  return { bill, members, places, people, rounding, nicknames };
}

function buildEngineConfig(
  input: BillInput,
  members: Member[],
  adjRows: Array<{ place_id: string; amount_sen: number; from_month: string }>
): Bill["config"] {
  switch (input.method) {
    case "equal":
      return {} as Bill["config"];

    case "adjusted": {
      // Rent adjustments are per place, effective from a month; the latest
      // one at or before the bill's month applies.
      const adjustments: Record<string, number> = {};
      for (const m of members) {
        const adj = adjRows
          .filter((a) => a.place_id === m.placeId && a.from_month <= input.month)
          .sort((a, b) => b.from_month.localeCompare(a.from_month))[0];
        adjustments[m.placeId] = adj ? adj.amount_sen : 0;
      }
      return { adjustments };
    }

    case "pools": {
      const c = input.config as { sharedBp?: number; acBp?: number; nonacBp?: number };
      return {
        sharedBp: Number(c.sharedBp ?? 0),
        acBp: Number(c.acBp ?? 0),
        nonacBp: Number(c.nonacBp ?? 0),
      };
    }

    case "gap": {
      const c = input.config as { gapSen?: number };
      return { gapSen: Number(c.gapSen ?? 0) };
    }

    case "percent": {
      const c = input.config as { percents?: Record<string, number> };
      const percents: Record<string, number> = {};
      for (const m of members) {
        percents[m.personId] = Number(c.percents?.[m.personId] ?? 0);
      }
      return { percents };
    }

    case "custom": {
      const c = input.config as { amounts?: Record<string, number> };
      const amounts: Record<string, number> = {};
      for (const m of members) {
        amounts[m.personId] = Number(c.amounts?.[m.personId] ?? 0);
      }
      return { amounts };
    }
  }
}

function memberExtras(input: BillInput, personId: string) {
  const percent =
    input.method === "percent"
      ? Number((input.config as { percents?: Record<string, number> }).percents?.[personId] ?? 0)
      : null;
  const custom =
    input.method === "custom"
      ? Number((input.config as { amounts?: Record<string, number> }).amounts?.[personId] ?? 0)
      : null;
  return { percent_bp: percent, custom_sen: custom };
}

// Preview: split without saving.
export async function previewBill(houseId: string, input: BillInput) {
  const ctx = await buildEngineContext(houseId, input);
  const result = splitBill(ctx);
  if (!result.ok) {
    throw new ApiError(400, result.error.code, result.error.message);
  }
  return { result, ctx };
}

// Create: validate, split, save bill + members + shares in one transaction.
export async function createBill(houseId: string, input: BillInput) {
  const prisma = getPrisma();
  await assertMonthOpen(houseId, input.month);
  const ctx = await buildEngineContext(houseId, input);
  const result = splitBill(ctx);
  if (!result.ok) {
    throw new ApiError(400, result.error.code, result.error.message);
  }

  return prisma.$transaction(async (tx) => {
    const created = await tx.bill.create({
      data: {
        house_id: houseId,
        month: input.month,
        type: input.type,
        label: input.label,
        amount_sen: input.amountSen,
        method: input.method,
        config: input.config as object,
      },
    });

    for (const m of input.memberIds) {
      await tx.bill_member.create({
        data: { bill_id: created.id, person_id: m, ...memberExtras(input, m) },
      });
    }

    for (const share of result.shares) {
      await tx.bill_share.create({
        data: {
          bill_id: created.id,
          person_id: share.personId,
          amount_sen: share.amountSen,
          lines: share.lines as unknown as object,
        },
      });
    }

    return created.id;
  });
}

// List bills for a month.
export async function listBills(houseId: string, month: string) {
  const prisma = getPrisma();
  return prisma.bill.findMany({
    where: { house_id: houseId, month },
    orderBy: { created_at: "asc" },
    include: { shares: { select: { person_id: true, amount_sen: true } } },
  });
}

// Get one bill (house-scoped).
export async function getBill(houseId: string, billId: string) {
  const prisma = getPrisma();
  const bill = await prisma.bill.findFirst({
    where: { id: billId, house_id: houseId },
    include: {
      members: { select: { person_id: true, percent_bp: true, custom_sen: true } },
      shares: { select: { person_id: true, amount_sen: true, lines: true } },
    },
  });
  if (!bill) throw new ApiError(404, "NOT_FOUND", "Bill not found");
  return bill;
}

// Update with optimistic locking: stale version -> 409. Recomputes shares.
export async function updateBill(
  houseId: string,
  billId: string,
  version: number,
  input: BillInput
) {
  const prisma = getPrisma();

  const existing = await prisma.bill.findFirst({
    where: { id: billId, house_id: houseId },
    select: { id: true, version: true },
  });
  if (!existing) throw new ApiError(404, "NOT_FOUND", "Bill not found");
  if (existing.version !== version) {
    throw new ApiError(409, "STALE_VERSION", "This bill changed. Reload and try again.");
  }
  await assertMonthOpen(houseId, input.month);

  const ctx = await buildEngineContext(houseId, input);
  const result = splitBill(ctx);
  if (!result.ok) {
    throw new ApiError(400, result.error.code, result.error.message);
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.bill.updateMany({
      where: { id: billId, house_id: houseId, version },
      data: {
        month: input.month,
        type: input.type,
        label: input.label,
        amount_sen: input.amountSen,
        method: input.method,
        config: input.config as object,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ApiError(409, "STALE_VERSION", "This bill changed. Reload and try again.");
    }

    await tx.bill_member.deleteMany({ where: { bill_id: billId } });
    await tx.bill_share.deleteMany({ where: { bill_id: billId } });

    for (const m of input.memberIds) {
      await tx.bill_member.create({
        data: { bill_id: billId, person_id: m, ...memberExtras(input, m) },
      });
    }

    for (const share of result.shares) {
      await tx.bill_share.create({
        data: {
          bill_id: billId,
          person_id: share.personId,
          amount_sen: share.amountSen,
          lines: share.lines as unknown as object,
        },
      });
    }

    return billId;
  });
}

export async function deleteBill(houseId: string, billId: string) {
  const prisma = getPrisma();
  const bill = await prisma.bill.findFirst({
    where: { id: billId, house_id: houseId },
    select: { id: true, month: true },
  });
  if (!bill) throw new ApiError(404, "NOT_FOUND", "Bill not found");
  await assertMonthOpen(houseId, bill.month);
  await prisma.bill.delete({ where: { id: billId } });
}

// Boot-time migration for the "Why do I pay this?" lines: rewrite the
// stored structured lines of OPEN LIVE months with the current engine
// output. Closed months keep their frozen copy and are never touched.
// Amounts are never changed: each bill_share row keeps its amount_sen and
// only lines is rewritten; a row whose re-split amount disagrees with the
// stored amount (inputs changed since the save) keeps its old lines too.
// Idempotent: rows whose lines are already current are skipped. Called at
// server boot from src/instrumentation.ts.
export async function rewriteOpenLiveLines(): Promise<void> {
  const prisma = getPrisma();
  const houses = await prisma.house.findMany({ select: { id: true } });

  for (const { id: houseId } of houses) {
    const closedMonths = await prisma.house_month.findMany({
      where: { house_id: houseId, status: "closed" },
      select: { month: true },
    });
    const closed = closedMonths.map((m) => m.month);
    const bills = await prisma.bill.findMany({
      where: { house_id: houseId, month: { notIn: closed } },
      include: { members: { select: { person_id: true, percent_bp: true, custom_sen: true } } },
    });

    for (const bill of bills) {
      const input: BillInput = {
        month: bill.month,
        type: bill.type as BillInput["type"],
        label: bill.label,
        amountSen: bill.amount_sen,
        method: bill.method as BillInput["method"],
        memberIds: bill.members.map((m) => m.person_id),
        config: bill.config as Record<string, unknown>,
      };

      let result: Awaited<ReturnType<typeof splitBill>>;
      try {
        const ctx = await buildEngineContext(houseId, input);
        result = splitBill(ctx);
      } catch {
        continue; // e.g. a member with no occupancy that month: keep old lines
      }
      if (!result.ok) continue; // invalid now: keep the old lines

      for (const share of result.shares) {
        const stored = await prisma.bill_share.findUnique({
          where: { bill_id_person_id: { bill_id: bill.id, person_id: share.personId } },
          select: { amount_sen: true, lines: true },
        });
        if (!stored || stored.amount_sen !== share.amountSen) continue;
        if (JSON.stringify(stored.lines) === JSON.stringify(share.lines)) continue;
        // updateMany, not update: a house (e.g. an expired demo) can be
        // deleted between the read and the write; a missing row is not an
        // error for a boot-time migration.
        await prisma.bill_share.updateMany({
          where: { bill_id: bill.id, person_id: share.personId },
          data: { lines: share.lines as unknown as object },
        });
      }
    }
  }
}

// An occupancy, adjustment or rounding change can leave an open bill that
// cannot be re-split: a member with no room that month (NO_PLACE), or
// inputs that no longer validate. Its old shares are kept, and the caller
// tells the manager which bills to open and update by hand.
export type NeedsReview = Array<{ billId: string; month: string; label: string }>;

// The occupancy rows buildEngineContext selects from.
export type OccupancyRow = {
  id: string;
  house_id: string;
  person_id: string;
  place_id: string;
  from_month: string;
  to_month: string | null;
};

// Recalculate all open live months' bills. Called when occupancy,
// adjustments or rounding change (section 4: open live months only).
// Bills that cannot be re-split now are skipped (old shares kept) and
// reported in needsReview; other errors still propagate.
export async function recalculateOpenLiveMonths(
  houseId: string
): Promise<{ needsReview: NeedsReview }> {
  const prisma = getPrisma();
  const closedMonths = await prisma.house_month.findMany({
    where: { house_id: houseId, status: "closed" },
    select: { month: true },
  });
  const closed = new Set(closedMonths.map((m) => m.month));

  const bills = await prisma.bill.findMany({
    where: { house_id: houseId, month: { notIn: [...closed] } },
    include: { members: { select: { person_id: true, percent_bp: true, custom_sen: true } } },
  });

  const needsReview: NeedsReview = [];

  for (const bill of bills) {
    const input: BillInput = {
      month: bill.month,
      type: bill.type as BillInput["type"],
      label: bill.label,
      amountSen: bill.amount_sen,
      method: bill.method as BillInput["method"],
      memberIds: bill.members.map((m) => m.person_id),
      config: bill.config as Record<string, unknown>,
    };

    let result: Awaited<ReturnType<typeof splitBill>>;
    try {
      const ctx = await buildEngineContext(houseId, input);
      result = splitBill(ctx);
    } catch (e) {
      if (e instanceof ApiError && e.code === "NO_PLACE") {
        // The person has no room that month: keep the old shares; the
        // manager is told to update the bill by hand.
        needsReview.push({ billId: bill.id, month: bill.month, label: bill.label });
        continue;
      }
      throw e;
    }
    if (!result.ok) {
      // Invalid after the change: leave the old shares, flag for review.
      needsReview.push({ billId: bill.id, month: bill.month, label: bill.label });
      continue;
    }

    await prisma.$transaction(async (tx) => {
      await tx.bill_share.deleteMany({ where: { bill_id: bill.id } });
      for (const share of result.shares) {
        await tx.bill_share.create({
          data: {
            bill_id: bill.id,
            person_id: share.personId,
            amount_sen: share.amountSen,
            lines: share.lines as unknown as object,
          },
        });
      }
      await tx.bill.update({
        where: { id: bill.id },
        data: { version: { increment: 1 } },
      });
    });
  }

  return { needsReview };
}
