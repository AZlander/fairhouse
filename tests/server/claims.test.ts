// Server tests for the claim flow. Uses TEST_DATABASE_URL only (never the
// real DATABASE_URL); the whole file skips when TEST_DATABASE_URL is unset.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { claimNickname } from "../../src/server/houses";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

async function newSessionRow(houseId: string) {
  const prisma = getTestPrisma();
  return prisma.session.create({
    data: {
      house_id: houseId,
      token_hash: "th-" + Math.random().toString(36).slice(2),
      is_manager: false,
      expires_at: new Date(Date.now() + 3600_000),
    },
  });
}

describe.skipIf(!dbAvailable)("claim race", () => {
  let houseId: string;
  let personId: string;

  beforeAll(async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "Claim Race Test House",
        link_hash: "test-" + Math.random().toString(36).slice(2),
        recovery_hash: "test-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;
    const person = await prisma.person.create({
      data: { house_id: houseId, nickname: "Contender", sort: 0 },
    });
    personId = person.id;
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: houseId } });
  });

  it("two simultaneous claims for one person: exactly one succeeds", async () => {
    const sessionA = await newSessionRow(houseId);
    const sessionB = await newSessionRow(houseId);

    const results = await Promise.allSettled([
      claimNickname(houseId, sessionA.id, personId),
      claimNickname(houseId, sessionB.id, personId),
    ]);

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const rejection = rejected[0] as PromiseRejectedResult;
    expect(rejection.reason).toMatchObject({ status: 409, code: "TAKEN" });

    // Exactly one session holds the person.
    const prisma = getTestPrisma();
    const holders = await prisma.session.count({
      where: { house_id: houseId, person_id: personId },
    });
    expect(holders).toBe(1);
  });

  it("a claimed name rejects a later claim with the reset message", async () => {
    // Release the person from the previous test's winning session first.
    const prisma = getTestPrisma();
    await prisma.session.updateMany({
      where: { house_id: houseId, person_id: personId },
      data: { person_id: null },
    });

    const winner = await newSessionRow(houseId);
    await claimNickname(houseId, winner.id, personId);

    const loser = await newSessionRow(houseId);
    await expect(claimNickname(houseId, loser.id, personId)).rejects.toMatchObject({
      status: 409,
      code: "TAKEN",
      message: "This name is already taken. Ask the manager to reset it.",
    });
  });
});
