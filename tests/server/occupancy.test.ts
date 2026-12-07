// setOccupancy / endOccupancy: placing someone from month M means that
// room is their only room from M onward; a move-out can strand an open
// bill (NO_PLACE) without failing halfway. Uses TEST_DATABASE_URL only;
// skips when unset. Names are invented.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill } from "../../src/server/bills";
import {
  createPlace,
  createPerson,
  setOccupancy,
  endOccupancy,
  setAdjustment,
} from "../../src/server/setup";
import { closeMonth } from "../../src/server/months";
import { ApiError } from "../../src/server/api";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const RM = (ringgit: number) => Math.round(ringgit * 100);

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

describe.skipIf(!dbAvailable)("occupancy: one room per person per month", () => {
  let prisma: ReturnType<typeof getPrisma>;
  let houseId: string;
  const people: Record<string, string> = {};
  const places: Record<string, string> = {};

  // A person's occupancies covering a month.
  async function covering(nickname: string, month: string) {
    const rows = await prisma.occupancy.findMany({
      where: {
        house_id: houseId,
        person_id: people[nickname],
        from_month: { lte: month },
        OR: [{ to_month: null }, { to_month: { gte: month } }],
      },
    });
    return rows.sort((a, b) => a.from_month.localeCompare(b.from_month));
  }

  async function place(nickname: string, room: string, fromMonth: string) {
    return setOccupancy(houseId, {
      personId: people[nickname],
      placeId: places[room],
      fromMonth,
    });
  }

  beforeAll(async () => {
    prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "Occupancy Test House",
        link_hash: "occ-" + Math.random().toString(36).slice(2),
        recovery_hash: "occ-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;

    places.small = (await createPlace(houseId, { label: "Small room", hasAc: false })).id;
    places.big = (await createPlace(houseId, { label: "Big room", hasAc: true })).id;

    for (const name of ["Aina", "Ben", "Chong"]) {
      people[name] = (await createPerson(houseId, { nickname: name })).id;
    }
  });

  afterAll(async () => {
    await prisma.house.delete({ where: { id: houseId } });
  });

  it("placing in a second room from the same month replaces the first", async () => {
    await place("Aina", "small", "2026-12");
    await place("Aina", "big", "2026-12");

    const rows = await covering("Aina", "2026-12");
    expect(rows.length).toBe(1);
    expect(rows[0].place_id).toBe(places.big);
    expect(rows[0].from_month).toBe("2026-12");
    expect(rows[0].to_month).toBeNull();
  });

  it("move out then place from the same month leaves one occupancy", async () => {
    const first = await place("Ben", "small", "2026-12");
    await endOccupancy(houseId, first.occupancy.id, "2026-12");
    await place("Ben", "big", "2026-12");

    const rows = await covering("Ben", "2026-12");
    expect(rows.length).toBe(1);
    expect(rows[0].place_id).toBe(places.big);
  });

  it("placing from a later month ends the earlier room the month before", async () => {
    await place("Chong", "small", "2026-10");
    await place("Chong", "big", "2026-12");

    const rows = await prisma.occupancy.findMany({
      where: { house_id: houseId, person_id: people.Chong },
      orderBy: { from_month: "asc" },
    });
    expect(rows.length).toBe(2);
    expect(rows[0].place_id).toBe(places.small);
    expect(rows[0].from_month).toBe("2026-10");
    expect(rows[0].to_month).toBe("2026-11");
    expect(rows[1].place_id).toBe(places.big);
    expect(rows[1].from_month).toBe("2026-12");
    expect(rows[1].to_month).toBeNull();
  });

  it("placing from an earlier month deletes the later placement", async () => {
    // Aina already lives in Big room (2026-12). A future Small-room
    // placement from 2027-02 must be replaced by the 2026-12 placement.
    await place("Aina", "small", "2027-02");
    await place("Aina", "big", "2026-12");

    const rows = await prisma.occupancy.findMany({
      where: { house_id: houseId, person_id: people.Aina },
    });
    expect(rows.length).toBe(1);
    expect(rows[0].place_id).toBe(places.big);
    expect(rows[0].from_month).toBe("2026-12");
    expect(rows[0].to_month).toBeNull();
    // Big room covers both months.
    expect((await covering("Aina", "2026-12")).length).toBe(1);
    expect((await covering("Aina", "2027-02")).length).toBe(1);
  });

  it("rejects placements that would rewrite a closed month; later months are fine", async () => {
    const session = await prisma.session.create({
      data: {
        house_id: houseId,
        token_hash: "occ-" + Math.random().toString(36).slice(2),
        is_manager: true,
        expires_at: new Date(Date.now() + 3600_000),
      },
    });
    await closeMonth(houseId, session.id, "2026-12");

    for (const fromMonth of ["2026-12", "2026-11"]) {
      await expect(place("Aina", "big", fromMonth)).rejects.toMatchObject({
        status: 409,
        code: "MONTH_CLOSED",
      });
    }
    await expect(place("Aina", "big", "2027-01")).resolves.toBeTruthy();

    // A move-out that would rewrite the closed month is rejected too.
    // Chong's Big-room placement starts 2026-12, so the closed guard
    // is what fires here.
    const open = await prisma.occupancy.findFirst({
      where: { house_id: houseId, person_id: people.Chong, to_month: null },
    });
    expect(open).not.toBeNull();
    await expect(
      endOccupancy(houseId, open!.id, "2026-12")
    ).rejects.toMatchObject({ status: 409, code: "MONTH_CLOSED" });

    // The message names the closed month.
    await expect(place("Chong", "big", "2026-12")).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof ApiError &&
        e.status === 409 &&
        e.message.includes("December 2026")
    );
  });

  it("rejects a move-out month before the move-in month", async () => {
    // Placed from 2027-01: 2026-12 is before the move-in, and the
    // from-month check fires before the closed-month guard.
    const placed = await place("Ben", "big", "2027-01");
    await expect(
      endOccupancy(houseId, placed.occupancy.id, "2026-12")
    ).rejects.toMatchObject({ status: 400, code: "INVALID" });
  });

  it("a move-out that strands an open bill reports it instead of throwing", async () => {
    // Fresh house so the shared house's closed 2026-12 cannot interfere.
    const house = await prisma.house.create({
      data: {
        name: "Strand Test House",
        link_hash: "strand-" + Math.random().toString(36).slice(2),
        recovery_hash: "strand-" + Math.random().toString(36).slice(2),
      },
    });
    const strandId = house.id;
    try {
      const roomA = (await createPlace(strandId, { label: "Room A", hasAc: false })).id;
      const roomB = (await createPlace(strandId, { label: "Room B", hasAc: false })).id;
      const devi = (await createPerson(strandId, { nickname: "Devi" })).id;
      const farid = (await createPerson(strandId, { nickname: "Farid" })).id;

      await setOccupancy(strandId, { personId: devi, placeId: roomA, fromMonth: "2026-11" });
      await setOccupancy(strandId, { personId: farid, placeId: roomB, fromMonth: "2026-11" });

      const stranded = await createBill(strandId, {
        month: "2027-01",
        type: "rent",
        label: "Stranded rent",
        amountSen: RM(1000),
        method: "equal",
        memberIds: [devi, farid],
        config: {},
      });
      const healthy = await createBill(strandId, {
        month: "2027-02",
        type: "rent",
        label: "Healthy rent",
        amountSen: RM(1000),
        method: "equal",
        memberIds: [farid],
        config: {},
      });

      // Move Devi out in 2026-12: 2027-01's bill has no room for her.
      const open = await prisma.occupancy.findFirst({
        where: { house_id: strandId, person_id: devi, to_month: null },
      });
      const result = await endOccupancy(strandId, open!.id, "2026-12");

      expect(result.needsReview).toEqual([
        { billId: stranded, month: "2027-01", label: "Stranded rent" },
      ]);

      // The stranded bill keeps its old shares; the healthy one was
      // recalculated (single member: whole bill).
      const strandedShare = await prisma.bill_share.findFirst({
        where: { bill_id: stranded, person_id: devi },
      });
      expect(strandedShare?.amount_sen).toBe(RM(500)); // old 2-way split
      const healthyShare = await prisma.bill_share.findFirst({
        where: { bill_id: healthy, person_id: farid },
      });
      expect(healthyShare?.amount_sen).toBe(RM(1000));
    } finally {
      await prisma.house.delete({ where: { id: strandId } });
    }
  });

  it("after a same-month correction, a rent bill uses the new room's adjustment", async () => {
    const house = await prisma.house.create({
      data: {
        name: "Correction Test House",
        link_hash: "corr-" + Math.random().toString(36).slice(2),
        recovery_hash: "corr-" + Math.random().toString(36).slice(2),
      },
    });
    const corrId = house.id;
    try {
      const wrong = (await createPlace(corrId, { label: "Wrong room", hasAc: false })).id;
      const right = (await createPlace(corrId, { label: "Right room", hasAc: false })).id;
      const gopal = (await createPerson(corrId, { nickname: "Gopal" })).id;

      await setAdjustment(corrId, { placeId: wrong, amountSen: RM(90), fromMonth: "2026-01" });
      await setAdjustment(corrId, { placeId: right, amountSen: RM(10), fromMonth: "2026-01" });

      // Wrong placement, then the correction from the same month.
      await setOccupancy(corrId, { personId: gopal, placeId: wrong, fromMonth: "2026-12" });
      const { occupancy } = await setOccupancy(corrId, {
        personId: gopal,
        placeId: right,
        fromMonth: "2026-12",
      });
      expect(occupancy.place_id).toBe(right);

      const billId = await createBill(corrId, {
        month: "2026-12",
        type: "rent",
        label: "Rent",
        amountSen: RM(1100),
        method: "adjusted",
        memberIds: [gopal],
        config: {},
      });
      const share = await prisma.bill_share.findFirst({
        where: { bill_id: billId, person_id: gopal },
      });
      // One member: base (1100 - 10) + adjustment 10 = 1100. With the
      // wrong room it would be base 1010 + 90 = 1100 too — the amount
      // alone cannot tell them apart, the lines can.
      expect(share?.amount_sen).toBe(RM(1100));
      const lines = share?.lines as Array<{ kind: string; adjustmentSen?: number }>;
      const adjLine = lines.find((l) => l.kind === "rent_adjustment");
      expect(adjLine?.adjustmentSen).toBe(RM(10)); // Right room's RM10, not Wrong room's RM90
    } finally {
      await prisma.house.delete({ where: { id: corrId } });
    }
  });
});
