// Setup services: places, people, occupancy, rent adjustments, fees,
// rounding. All queries filter by the session's house (SYSTEM_DESIGN.md
// section 3). People with shares are deactivated, never deleted (section 8).
import { z } from "zod";
import { getPrisma } from "./db";
import { ApiError } from "./api";
import { recalculateOpenLiveMonths, type NeedsReview, type OccupancyRow } from "./bills";
import { monthLabel } from "@/lib/months";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must be YYYY-MM");

export const placeInput = z.object({
  label: z.string().trim().min(1).max(60),
  hasAc: z.boolean(),
});

export const personInput = z.object({
  nickname: z.string().trim().min(1).max(30),
});

export const occupancyInput = z.object({
  personId: z.string().min(1),
  placeId: z.string().min(1),
  fromMonth: monthSchema,
});

export const adjustmentInput = z.object({
  placeId: z.string().min(1),
  amountSen: z.number().int().min(-100_000_000).max(100_000_000),
  fromMonth: monthSchema,
});

export const feeInput = z.object({
  personId: z.string().min(1),
  label: z.string().trim().min(1).max(60),
  amountSen: z.number().int().min(1).max(100_000_000),
  fromMonth: monthSchema,
});

export async function listSetup(houseId: string) {
  const prisma = getPrisma();
  const [places, people, occupancies, adjustments, fees, house] =
    await prisma.$transaction([
      prisma.place.findMany({ where: { house_id: houseId }, orderBy: { sort: "asc" } }),
      prisma.person.findMany({ where: { house_id: houseId }, orderBy: { sort: "asc" } }),
      prisma.occupancy.findMany({ where: { house_id: houseId } }),
      prisma.rent_adjustment.findMany({ where: { house_id: houseId } }),
      prisma.fee.findMany({ where: { house_id: houseId } }),
      prisma.house.findUnique({ where: { id: houseId } }),
    ]);
  return { places, people, occupancies, adjustments, fees, house };
}

// ---- Places ----

export async function createPlace(houseId: string, input: z.infer<typeof placeInput>) {
  const prisma = getPrisma();
  const count = await prisma.place.count({ where: { house_id: houseId } });
  return prisma.place.create({
    data: { house_id: houseId, label: input.label, has_ac: input.hasAc, sort: count },
  });
}

export async function deletePlace(houseId: string, placeId: string) {
  const prisma = getPrisma();
  const place = await prisma.place.findFirst({
    where: { id: placeId, house_id: houseId },
    select: { id: true },
  });
  if (!place) throw new ApiError(404, "NOT_FOUND", "Place not found");

  const inUse = await prisma.occupancy.findFirst({
    where: { place_id: placeId },
    select: { id: true },
  });
  if (inUse) {
    throw new ApiError(409, "IN_USE", "Someone lives here. Move them first.");
  }
  await prisma.place.delete({ where: { id: placeId } });
}

// ---- People ----

export async function createPerson(houseId: string, input: z.infer<typeof personInput>) {
  const prisma = getPrisma();
  const existing = await prisma.person.findFirst({
    where: { house_id: houseId, nickname: input.nickname },
    select: { id: true },
  });
  if (existing) {
    throw new ApiError(409, "DUPLICATE", "That name is already in the house");
  }
  const count = await prisma.person.count({ where: { house_id: houseId } });
  return prisma.person.create({
    data: { house_id: houseId, nickname: input.nickname, sort: count },
  });
}

// A person with shares is set inactive, never hard-deleted (section 8).
export async function deactivatePerson(houseId: string, personId: string) {
  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id: personId, house_id: houseId },
    select: { id: true },
  });
  if (!person) throw new ApiError(404, "NOT_FOUND", "Person not found");

  const hasShares = await prisma.bill_share.findFirst({
    where: { person_id: personId },
    select: { person_id: true },
  });
  if (hasShares) {
    await prisma.person.update({
      where: { id: personId },
      data: { active: false },
    });
    return { deactivated: true };
  }
  await prisma.person.delete({ where: { id: personId } });
  return { deleted: true };
}

// ---- Occupancy ----

// Placing someone from month M means: from M onward, this is their only
// room. Within one transaction, any earlier occupancy still open at M is
// ended the month before, and any placement starting at M or later is
// deleted (a correction replaces it). Closed months are never rewritten
// (their frozen report and privacy check read this table), so a closed
// month at or after M blocks the placement.
export async function setOccupancy(
  houseId: string,
  input: z.infer<typeof occupancyInput>
): Promise<{ occupancy: OccupancyRow; needsReview: NeedsReview }> {
  const prisma = getPrisma();

  const person = await prisma.person.findFirst({
    where: { id: input.personId, house_id: houseId },
    select: { id: true },
  });
  const place = await prisma.place.findFirst({
    where: { id: input.placeId, house_id: houseId },
    select: { id: true },
  });
  if (!person || !place) {
    throw new ApiError(404, "NOT_FOUND", "Person or place not found");
  }

  await assertNoClosedMonthAtOrAfter(houseId, input.fromMonth);

  const created = await prisma.$transaction(async (tx) => {
    // Earlier placements still open at M: end them the month before.
    await tx.occupancy.updateMany({
      where: {
        person_id: input.personId,
        house_id: houseId,
        from_month: { lt: input.fromMonth },
        OR: [{ to_month: null }, { to_month: { gte: input.fromMonth } }],
      },
      data: { to_month: previousMonth(input.fromMonth) },
    });
    // Placements starting at M or later: replaced by this placement.
    await tx.occupancy.deleteMany({
      where: {
        person_id: input.personId,
        house_id: houseId,
        from_month: { gte: input.fromMonth },
      },
    });
    return tx.occupancy.create({
      data: {
        house_id: houseId,
        person_id: input.personId,
        place_id: input.placeId,
        from_month: input.fromMonth,
      },
    });
  });

  const { needsReview } = await recalculateOpenLiveMonths(houseId);
  return { occupancy: created, needsReview };
}

export async function endOccupancy(
  houseId: string,
  occupancyId: string,
  toMonth: string
): Promise<{ needsReview: NeedsReview }> {
  const month = monthSchema.parse(toMonth);
  const prisma = getPrisma();
  const occ = await prisma.occupancy.findFirst({
    where: { id: occupancyId, house_id: houseId },
    select: { id: true, from_month: true },
  });
  if (!occ) throw new ApiError(404, "NOT_FOUND", "Occupancy not found");
  if (month < occ.from_month) {
    throw new ApiError(400, "INVALID", "Move-out month is before they moved in");
  }
  await assertNoClosedMonthAtOrAfter(houseId, month);

  await prisma.occupancy.update({
    where: { id: occupancyId },
    data: { to_month: month },
  });
  const { needsReview } = await recalculateOpenLiveMonths(houseId);
  return { needsReview };
}

// ---- Rent adjustments ----

export async function setAdjustment(
  houseId: string,
  input: z.infer<typeof adjustmentInput>
) {
  const prisma = getPrisma();
  const place = await prisma.place.findFirst({
    where: { id: input.placeId, house_id: houseId },
    select: { id: true },
  });
  if (!place) throw new ApiError(404, "NOT_FOUND", "Place not found");

  // One adjustment per place and from-month: replace if it exists.
  await prisma.rent_adjustment.deleteMany({
    where: { place_id: input.placeId, from_month: input.fromMonth },
  });
  const created = await prisma.rent_adjustment.create({
    data: {
      house_id: houseId,
      place_id: input.placeId,
      amount_sen: input.amountSen,
      from_month: input.fromMonth,
    },
  });
  const { needsReview } = await recalculateOpenLiveMonths(houseId);
  return { adjustment: created, needsReview };
}

export async function deleteAdjustment(houseId: string, adjustmentId: string) {
  const prisma = getPrisma();
  const adj = await prisma.rent_adjustment.findFirst({
    where: { id: adjustmentId, house_id: houseId },
    select: { id: true },
  });
  if (!adj) throw new ApiError(404, "NOT_FOUND", "Adjustment not found");
  await prisma.rent_adjustment.delete({ where: { id: adjustmentId } });
}

// ---- Fees ----

export async function createFee(houseId: string, input: z.infer<typeof feeInput>) {
  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id: input.personId, house_id: houseId },
    select: { id: true },
  });
  if (!person) throw new ApiError(404, "NOT_FOUND", "Person not found");
  return prisma.fee.create({
    data: {
      house_id: houseId,
      person_id: input.personId,
      label: input.label,
      amount_sen: input.amountSen,
      from_month: input.fromMonth,
    },
  });
}

export async function deleteFee(houseId: string, feeId: string) {
  const prisma = getPrisma();
  const fee = await prisma.fee.findFirst({
    where: { id: feeId, house_id: houseId },
    select: { id: true },
  });
  if (!fee) throw new ApiError(404, "NOT_FOUND", "Fee not found");
  await prisma.fee.delete({ where: { id: feeId } });
}

// ---- House settings ----

export async function updateRounding(houseId: string, rounding: "exact" | "up5") {
  const prisma = getPrisma();
  await prisma.house.update({
    where: { id: houseId },
    data: { rounding },
  });
  return recalculateOpenLiveMonths(houseId);
}

// Delete house and all its data (cascade), manager only.
export async function deleteHouse(houseId: string) {
  const prisma = getPrisma();
  await prisma.house.delete({ where: { id: houseId } });
}

function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Closed months keep their frozen report, and their privacy check reads
// the occupancy table, so occupancies covering them must not be rewritten.
async function assertNoClosedMonthAtOrAfter(houseId: string, month: string) {
  const prisma = getPrisma();
  const closed = await prisma.house_month.findFirst({
    where: { house_id: houseId, status: "closed", month: { gte: month } },
    select: { month: true },
  });
  if (closed) {
    throw new ApiError(
      409,
      "MONTH_CLOSED",
      `${monthLabel(closed.month)} or a later month is closed. Reopen it or pick a later month.`
    );
  }
}
