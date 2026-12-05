// Swap check service (section 5.6). Prices per place come only from the
// engine's computeSwapPrices and are frozen in swap_round.prices. While a
// round is open, only "x of n answered" is visible — never who chose what.
// After closing: counts only. n counts only people with an occupancy in
// that month.
import { z } from "zod";
import { getPrisma } from "./db";
import { ApiError } from "./api";
import { computeSwapPrices } from "@/engine/swap";
import { buildEngineContext, type BillInput } from "./bills";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const swapRoundInput = z.object({ month: monthSchema });

// Members with an occupancy in the month: the eligible choosers.
export async function peopleInMonth(houseId: string, month: string) {
  const prisma = getPrisma();
  const occupancies = await prisma.occupancy.findMany({
    where: {
      house_id: houseId,
      from_month: { lte: month },
      OR: [{ to_month: null }, { to_month: { gte: month } }],
    },
    include: {
      person: { select: { id: true, nickname: true, sort: true, active: true } },
      place: { select: { id: true, label: true, has_ac: true, sort: true } },
    },
  });
  return occupancies.filter((o) => o.person.active);
}

export async function openSwapRound(
  houseId: string,
  month: string,
  memberIds: string[]
) {
  const prisma = getPrisma();

  const parsed = monthSchema.safeParse(month);
  if (!parsed.success) {
    throw new ApiError(400, "INVALID", "Pick a month for the swap check");
  }

  // One open round per month: a new one is blocked until the manager
  // closes the open round.
  const open = await prisma.swap_round.findFirst({
    where: { house_id: houseId, month, status: "open" },
    select: { id: true },
  });
  if (open) {
    throw new ApiError(409, "ROUND_OPEN", "Close the open round first");
  }

  const billRows = await prisma.bill.findMany({
    where: { house_id: houseId, month },
    include: { members: { select: { person_id: true } } },
  });

  // Only place-typed bills count (rent, electricity, water, wifi);
  // groceries and fees are left out (5.6).
  const PLACE_TYPES = new Set(["rent", "electricity", "water", "wifi"]);
  const placeBills = billRows.filter((b) => PLACE_TYPES.has(b.type));

  // Build engine bills through the shared context so adjusted rent gets
  // its per-place adjustments, exactly like the bills service.
  const places = await prisma.place.findMany({
    where: { house_id: houseId },
    orderBy: { sort: "asc" },
    select: { id: true, label: true, has_ac: true, sort: true },
  });
  const people = await prisma.person.findMany({
    where: { house_id: houseId },
    orderBy: { sort: "asc" },
    select: { id: true, sort: true },
  });
  const members = (await peopleInMonth(houseId, month)).map((o) => ({
    personId: o.person.id,
    placeId: o.place.id,
  }));

  const engineBills = [];
  for (const b of placeBills) {
    const input: BillInput = {
      month,
      type: b.type as BillInput["type"],
      label: b.label,
      amountSen: b.amount_sen,
      method: b.method as BillInput["method"],
      memberIds: b.members.map((m) => m.person_id),
      config: b.config as Record<string, unknown>,
    };
    const ctx = await buildEngineContext(houseId, input);
    engineBills.push(ctx.bill);
  }

  const result = computeSwapPrices({
    bills: engineBills,
    members,
    places: places.map((p) => ({
      id: p.id,
      hasAc: p.has_ac,
      sort: p.sort,
    })),
    people,
    rounding: (await prisma.house.findUnique({
      where: { id: houseId },
      select: { rounding: true },
    }))?.rounding === "up5"
      ? ("up5" as const)
      : ("exact" as const),
  });

  if (!result.ok) {
    throw new ApiError(400, result.error.code, result.error.message);
  }

  // Freeze prices with labels for display.
  const labelOf = new Map(places.map((p) => [p.id, p.label]));
  const frozenPrices = result.places.map((p) => ({
    placeId: p.placeId,
    label: labelOf.get(p.placeId) ?? p.placeId,
    priceSen: p.priceSen,
  }));

  const count = await prisma.swap_round.count({ where: { house_id: houseId, month } });
  return prisma.swap_round.create({
    data: {
      house_id: houseId,
      month,
      number: count + 1,
      status: "open",
      prices: { places: frozenPrices } as unknown as object,
    },
  });
}

export async function closeSwapRound(houseId: string, roundId: string) {
  const prisma = getPrisma();
  const round = await prisma.swap_round.findFirst({
    where: { id: roundId, house_id: houseId },
  });
  if (!round) throw new ApiError(404, "NOT_FOUND", "Round not found");
  if (round.status === "closed") {
    throw new ApiError(409, "ALREADY_CLOSED", "This round is already closed");
  }
  await prisma.swap_round.update({
    where: { id: roundId },
    data: { status: "closed" },
  });
}

// Save or change a person's choice while the round is open.
export async function saveChoice(
  houseId: string,
  roundId: string,
  personId: string,
  placeId: string
) {
  const prisma = getPrisma();
  const round = await prisma.swap_round.findFirst({
    where: { id: roundId, house_id: houseId },
  });
  if (!round) throw new ApiError(404, "NOT_FOUND", "Round not found");
  if (round.status !== "open") {
    throw new ApiError(409, "ROUND_CLOSED", "This round is closed");
  }

  // The chooser must have an occupancy in that month.
  const eligible = await peopleInMonth(houseId, round.month);
  const me = eligible.find((o) => o.person.id === personId);
  if (!me) {
    throw new ApiError(403, "NO_OCCUPANCY", "Only people living there this month can answer");
  }

  // The chosen place must exist in this house.
  const place = await prisma.place.findFirst({
    where: { id: placeId, house_id: houseId },
    select: { id: true },
  });
  if (!place) throw new ApiError(404, "NOT_FOUND", "Place not found");

  await prisma.swap_choice.upsert({
    where: { round_id_person_id: { round_id: roundId, person_id: personId } },
    create: { round_id: roundId, person_id: personId, place_id: placeId },
    update: { place_id: placeId },
  });
}

export type SwapRoundView = {
  id: string;
  number: number;
  month: string;
  status: "open" | "closed";
  prices: Array<{ placeId: string; label: string; priceSen: number }>;
  answered: number;
  eligible: number;
  // Counts, only after closing. Null while open.
  counts: Array<{ placeId: string; label: string; count: number }> | null;
  ownCount: number | null;
  everyoneAnsweredAndOwn: boolean | null;
  myChoice: string | null; // placeId, the caller's own choice
  myPlaceId: string | null;
};

export async function getSwapRoundView(
  houseId: string,
  roundId: string,
  viewerPersonId: string | null
): Promise<SwapRoundView> {
  const prisma = getPrisma();
  const round = await prisma.swap_round.findFirst({
    where: { id: roundId, house_id: houseId },
    include: { choices: true },
  });
  if (!round) throw new ApiError(404, "NOT_FOUND", "Round not found");

  const eligible = await peopleInMonth(houseId, round.month);
  const prices = (round.prices as { places: Array<{ placeId: string; label: string; priceSen: number }> })
    .places;

  const me = viewerPersonId ? eligible.find((o) => o.person.id === viewerPersonId) : null;
  const myChoice =
    viewerPersonId && round.status === "open"
      ? round.choices.find((c) => c.person_id === viewerPersonId)?.place_id ?? null
      : null;

  if (round.status === "open") {
    return {
      id: round.id,
      number: round.number,
      month: round.month,
      status: "open",
      prices,
      answered: round.choices.length,
      eligible: eligible.length,
      counts: null,
      ownCount: null,
      everyoneAnsweredAndOwn: null,
      myChoice,
      myPlaceId: me?.place.id ?? null,
    };
  }

  // Closed: counts only. Never who chose what.
  const labelOf = new Map(prices.map((p) => [p.placeId, p.label]));
  const countsMap = new Map<string, number>();
  for (const c of round.choices) {
    countsMap.set(c.place_id, (countsMap.get(c.place_id) ?? 0) + 1);
  }
  const counts = prices.map((p) => ({
    placeId: p.placeId,
    label: p.label,
    count: countsMap.get(p.placeId) ?? 0,
  }));

  const ownCount = eligible.filter((o) => {
    const choice = round.choices.find((c) => c.person_id === o.person.id);
    return choice?.place_id === o.place.id;
  }).length;

  const everyoneAnswered = round.choices.length >= eligible.length;
  const everyoneOwn = everyoneAnswered && ownCount === eligible.length;

  return {
    id: round.id,
    number: round.number,
    month: round.month,
    status: "closed",
    prices,
    answered: round.choices.length,
    eligible: eligible.length,
    counts,
    ownCount,
    everyoneAnsweredAndOwn: everyoneOwn,
    myChoice: null,
    myPlaceId: me?.place.id ?? null,
  };
}

export async function listRounds(houseId: string, month: string) {
  const prisma = getPrisma();
  return prisma.swap_round.findMany({
    where: { house_id: houseId, month },
    orderBy: { number: "asc" },
    select: { id: true, number: true, status: true },
  });
}

export async function hasOpenRound(houseId: string, month: string) {
  const prisma = getPrisma();
  const open = await prisma.swap_round.findFirst({
    where: { house_id: houseId, month, status: "open" },
    select: { id: true },
  });
  return open?.id ?? null;
}
