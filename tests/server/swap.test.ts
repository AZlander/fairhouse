// Swap check server tests (section 5.6): prices match T10; counts hidden
// while open (no names, no choices); agreement label rules. Invented
// demo house from 5.7: Master (AC): A, B; Regular: C, D; Single: E.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill } from "../../src/server/bills";
import { createPlace, createPerson, setOccupancy, setAdjustment } from "../../src/server/setup";
import {
  openSwapRound,
  closeSwapRound,
  saveChoice,
  getSwapRoundView,
} from "../../src/server/swap";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const RM = (ringgit: number) => Math.round(ringgit * 100);

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

async function seedHouse() {
  const prisma = getTestPrisma();
  const house = await prisma.house.create({
    data: {
      name: "Swap Test House",
      link_hash: "sw-" + Math.random().toString(36).slice(2),
      recovery_hash: "sw-" + Math.random().toString(36).slice(2),
    },
  });

  const places = {
    master: await createPlace(house.id, { label: "Master", hasAc: true }),
    regular: await createPlace(house.id, { label: "Regular", hasAc: false }),
    single: await createPlace(house.id, { label: "Single", hasAc: false }),
  };
  const people: Record<string, string> = {};
  for (const name of ["A", "B", "C", "D", "E"]) {
    people[name] = (await createPerson(house.id, { nickname: name })).id;
  }

  for (const [name, place] of [
    ["A", places.master],
    ["B", places.master],
    ["C", places.regular],
    ["D", places.regular],
    ["E", places.single],
  ] as const) {
    await setOccupancy(house.id, {
      personId: people[name],
      placeId: place.id,
      fromMonth: "2026-12",
    });
  }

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

  // T9's bills for the T10 month (T1 + T2 + T5 + T8; groceries left out).
  const all = [people.A, people.B, people.C, people.D, people.E];
  await createBill(house.id, {
    month: "2026-12",
    type: "rent",
    label: "Rent",
    amountSen: RM(1000),
    method: "adjusted",
    memberIds: all,
    config: {},
  });
  await createBill(house.id, {
    month: "2026-12",
    type: "electricity",
    label: "Electricity",
    amountSen: RM(150),
    method: "pools",
    memberIds: all,
    config: { sharedBp: 4000, acBp: 3000, nonacBp: 3000 },
  });
  await createBill(house.id, {
    month: "2026-12",
    type: "water",
    label: "Water",
    amountSen: RM(63.01),
    method: "equal",
    memberIds: all,
    config: {},
  });
  await createBill(house.id, {
    month: "2026-12",
    type: "wifi",
    label: "Wifi",
    amountSen: RM(120),
    method: "equal",
    memberIds: all,
    config: {},
  });

  return { house, people, places };
}

describe.skipIf(!dbAvailable)("swap check (5.6)", () => {
  let ctx: Awaited<ReturnType<typeof seedHouse>>;

  beforeAll(async () => {
    ctx = await seedHouse();
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: ctx.house.id } });
  });

  it("T10: prices are Master 285.10, Regular 257.60, Single 247.60", async () => {
    const round = await openSwapRound(ctx.house.id, "2026-12", []);
    const view = await getSwapRoundView(ctx.house.id, round.id, null);
    await closeSwapRound(ctx.house.id, round.id);

    const byLabel: Record<string, number> = {};
    for (const p of view.prices) byLabel[p.label] = p.priceSen;
    expect(byLabel).toEqual({
      Master: RM(285.1),
      Regular: RM(257.6),
      Single: RM(247.6),
    });
  });

  it("opening a second round while one is open returns 409", async () => {
    const round = await openSwapRound(ctx.house.id, "2026-12", []);
    await expect(
      openSwapRound(ctx.house.id, "2026-12", [])
    ).rejects.toMatchObject({ status: 409, message: "Close the open round first" });
    // After closing, opening again is allowed.
    await closeSwapRound(ctx.house.id, round.id);
    const next = await openSwapRound(ctx.house.id, "2026-12", []);
    await closeSwapRound(ctx.house.id, next.id);
  });

  it("while open: only x of n; no names, no choices, no counts", async () => {
    const round = await openSwapRound(ctx.house.id, "2026-12", []);
    await saveChoice(ctx.house.id, round.id, ctx.people.A, ctx.places.single.id);

    const view = await getSwapRoundView(ctx.house.id, round.id, ctx.people.E);
    await closeSwapRound(ctx.house.id, round.id);
    expect(view.status).toBe("open");
    expect(view.answered).toBe(1);
    expect(view.eligible).toBe(5);
    expect(view.counts).toBeNull();
    expect(view.ownCount).toBeNull();
    expect(view.everyoneAnsweredAndOwn).toBeNull();
    // A's choice is not visible to E: the view has no per-person choices.
    const viewJson = JSON.stringify(view);
    expect(viewJson).not.toContain('"A"');
  });

  it("choice can be changed while open; one choice per person", async () => {
    const round = await openSwapRound(ctx.house.id, "2026-12", []);
    // E picks regular, then changes to single.
    await saveChoice(ctx.house.id, round.id, ctx.people.E, ctx.places.regular.id);
    await saveChoice(ctx.house.id, round.id, ctx.people.E, ctx.places.single.id);

    const prisma = getTestPrisma();
    const choices = await prisma.swap_choice.findMany({
      where: { round_id: round.id, person_id: ctx.people.E },
    });
    expect(choices).toHaveLength(1);
    expect(choices[0].place_id).toBe(ctx.places.single.id);

    // After close, choices are frozen.
    await closeSwapRound(ctx.house.id, round.id);
    await expect(
      saveChoice(ctx.house.id, round.id, ctx.people.E, ctx.places.regular.id)
    ).rejects.toMatchObject({ status: 409 });
  });

  it("agreement label: only when everyone answered AND everyone chose own", async () => {
    // Everyone chooses their own place.
    const own = [
      [ctx.people.A, ctx.places.master],
      [ctx.people.B, ctx.places.master],
      [ctx.people.C, ctx.places.regular],
      [ctx.people.D, ctx.places.regular],
      [ctx.people.E, ctx.places.single],
    ] as const;
    const round = await openSwapRound(ctx.house.id, "2026-12", []);
    for (const [personId, placeId] of own) {
      await saveChoice(ctx.house.id, round.id, personId, placeId.id);
    }
    await closeSwapRound(ctx.house.id, round.id);
    const agreed = await getSwapRoundView(ctx.house.id, round.id, null);
    expect(agreed.everyoneAnsweredAndOwn).toBe(true);
    expect(agreed.ownCount).toBe(5);

    // Missing answers never claim agreement.
    const partial = await openSwapRound(ctx.house.id, "2026-12", []);
    for (const [personId, placeId] of own.slice(0, 3)) {
      await saveChoice(ctx.house.id, partial.id, personId, placeId.id);
    }
    await closeSwapRound(ctx.house.id, partial.id);
    const partialView = await getSwapRoundView(ctx.house.id, partial.id, null);
    expect(partialView.everyoneAnsweredAndOwn).toBe(false);
    expect(partialView.ownCount).toBe(3);
  });

  it("a person without occupancy in the month cannot answer", async () => {
    const prisma = getTestPrisma();
    const outsider = await prisma.person.create({
      data: { house_id: ctx.house.id, nickname: "Outsider", sort: 9 },
    });
    const round = await openSwapRound(ctx.house.id, "2026-12", []);
    await expect(
      saveChoice(ctx.house.id, round.id, outsider.id, ctx.places.single.id)
    ).rejects.toMatchObject({ status: 403 });
    await closeSwapRound(ctx.house.id, round.id);
    await prisma.person.delete({ where: { id: outsider.id } });
  });
});
