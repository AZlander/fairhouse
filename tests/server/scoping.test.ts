// House-scoping tests: a session from house X must get 404 for house Y's
// bills, people and places. Uses TEST_DATABASE_URL only; skips when unset.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill, getBill, listBills, updateBill, deleteBill } from "../../src/server/bills";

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
});
