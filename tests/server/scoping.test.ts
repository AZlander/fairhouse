// House-scoping tests: a session from house X must get 404 for house Y's
// bills, people and places. Uses TEST_DATABASE_URL only; skips when unset.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill, getBill, listBills, updateBill, deleteBill } from "../../src/server/bills";
import {
  deletePlace,
  deactivatePerson,
  setOccupancy,
  setAdjustment,
  deleteAdjustment,
  endOccupancy,
  createFee,
  deleteFee,
} from "../../src/server/setup";
import { resetClaim } from "../../src/server/houses";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

async function seedHouse(name: string) {
  const prisma = getTestPrisma();
  const house = await prisma.house.create({
    data: {
      name,
      link_hash: "s-" + Math.random().toString(36).slice(2),
      recovery_hash: "s-" + Math.random().toString(36).slice(2),
    },
  });
  const place = await prisma.place.create({
    data: { house_id: house.id, label: "Room one", has_ac: false, sort: 0 },
  });
  const person = await prisma.person.create({
    data: { house_id: house.id, nickname: "Member", sort: 0 },
  });
  const session = await prisma.session.create({
    data: {
      house_id: house.id,
      token_hash: "s-" + Math.random().toString(36).slice(2),
      is_manager: true,
      expires_at: new Date(Date.now() + 3600_000),
    },
  });
  await prisma.occupancy.create({
    data: {
      house_id: house.id,
      person_id: person.id,
      place_id: place.id,
      from_month: "2026-12",
    },
  });
  return { house, place, person, session };
}

describe.skipIf(!dbAvailable)("house scoping", () => {
  let houseX: Awaited<ReturnType<typeof seedHouse>>;
  let houseY: Awaited<ReturnType<typeof seedHouse>>;
  let billY: string;

  beforeAll(async () => {
    houseX = await seedHouse("House X");
    houseY = await seedHouse("House Y");

    // A bill in house Y.
    billY = await createBill(houseY.house.id, {
      month: "2026-12",
      type: "water",
      label: "Y water bill",
      amountSen: 6000,
      method: "equal",
      memberIds: [houseY.person.id],
      config: {},
    });
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: houseX.house.id } });
    await prisma.house.delete({ where: { id: houseY.house.id } });
  });

  it("house X's session gets 404 for house Y's bill", async () => {
    await expect(getBill(houseX.house.id, billY)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("house X's bill list never contains house Y's bill", async () => {
    const bills = await listBills(houseX.house.id, "2026-12");
    expect(bills.map((b) => b.id)).not.toContain(billY);
    expect(bills).toHaveLength(0);
  });

  it("house X cannot update or delete house Y's bill", async () => {
    await expect(
      updateBill(houseX.house.id, billY, 1, {
        month: "2026-12",
        type: "water",
        label: "Hijacked",
        amountSen: 1000,
        method: "equal",
        memberIds: [houseX.person.id],
        config: {},
      })
    ).rejects.toMatchObject({ status: 404 });

    await expect(deleteBill(houseX.house.id, billY)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("house X cannot delete house Y's place", async () => {
    await expect(
      deletePlace(houseX.house.id, houseY.place.id)
    ).rejects.toMatchObject({ status: 404 });

    // the place must still exist
    const prisma = getTestPrisma();
    const place = await prisma.place.findUnique({ where: { id: houseY.place.id } });
    expect(place).not.toBeNull();
  });

  it("house X cannot remove or reset house Y's person", async () => {
    await expect(
      deactivatePerson(houseX.house.id, houseY.person.id)
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      resetClaim(houseX.house.id, houseY.person.id)
    ).rejects.toMatchObject({ status: 404 });

    // the person must still exist and be active
    const prisma = getTestPrisma();
    const person = await prisma.person.findUnique({ where: { id: houseY.person.id } });
    expect(person).not.toBeNull();
    expect(person?.active).toBe(true);
  });

  it("house X cannot move house Y's person or touch their occupancy, adjustments and fees", async () => {
    // occupancy: place house Y's person from house X's context
    await expect(
      setOccupancy(houseX.house.id, {
        personId: houseY.person.id,
        placeId: houseX.place.id,
        fromMonth: "2026-12",
      })
    ).rejects.toMatchObject({ status: 404 });

    // end house Y's occupancy from house X's context
    const prisma = getTestPrisma();
    const occY = await prisma.occupancy.findFirst({
      where: { house_id: houseY.house.id },
    });
    expect(occY).not.toBeNull();
    await expect(
      endOccupancy(houseX.house.id, occY!.id, "2026-12")
    ).rejects.toMatchObject({ status: 404 });

    // adjustment on house Y's place from house X's context
    await expect(
      setAdjustment(houseX.house.id, {
        placeId: houseY.place.id,
        amountSen: 1000,
        fromMonth: "2026-12",
      })
    ).rejects.toMatchObject({ status: 404 });

    // adjustment created in house X must not appear in house Y
    const adjX = (
      await setAdjustment(houseX.house.id, {
        placeId: houseX.place.id,
        amountSen: 500,
        fromMonth: "2026-12",
      })
    ).adjustment;
    await expect(
      deleteAdjustment(houseY.house.id, adjX.id)
    ).rejects.toMatchObject({ status: 404 });

    // fee for house Y's person from house X's context
    await expect(
      createFee(houseX.house.id, {
        personId: houseY.person.id,
        label: "Hijack fee",
        amountSen: 100,
        fromMonth: "2026-12",
      })
    ).rejects.toMatchObject({ status: 404 });

    // fee created in house X must not be deletable from house Y
    const feeX = await createFee(houseX.house.id, {
      personId: houseX.person.id,
      label: "House X fee",
      amountSen: 100,
      fromMonth: "2026-12",
    });
    await expect(
      deleteFee(houseY.house.id, feeX.id)
    ).rejects.toMatchObject({ status: 404 });
  });
});
