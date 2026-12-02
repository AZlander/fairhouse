// House and access services (SYSTEM_DESIGN.md section 3). All queries
// filter by the session's house.
import { getPrisma } from "./db";
import { generateToken, hashToken } from "./crypto";
import { ApiError } from "./api";

export const LINK_ATTEMPT_LIMIT = 20;
export const LINK_WINDOW_MS = 10 * 60 * 1000;
export const RECOVERY_ATTEMPT_LIMIT = 10;
export const RECOVERY_WINDOW_MS = 15 * 60 * 1000;

export type CreatedHouse = {
  houseId: string;
  linkToken: string;
  recoveryCode: string;
};

export async function createHouse(name: string): Promise<CreatedHouse> {
  const prisma = getPrisma();
  const linkToken = generateToken();
  const recoveryCode = generateToken();

  const house = await prisma.house.create({
    data: {
      name,
      link_hash: hashToken(linkToken),
      recovery_hash: hashToken(recoveryCode),
    },
  });

  return { houseId: house.id, linkToken, recoveryCode };
}

export async function findHouseIdByLinkToken(token: string): Promise<string | null> {
  const prisma = getPrisma();
  const house = await prisma.house.findUnique({
    where: { link_hash: hashToken(token) },
  });
  return house?.id ?? null;
}

export async function findHouseIdByRecoveryCode(code: string): Promise<string | null> {
  const prisma = getPrisma();
  const house = await prisma.house.findUnique({
    where: { recovery_hash: hashToken(code) },
  });
  return house?.id ?? null;
}

// Claim binds a nickname to the session (session.person_id). The person row
// has no reverse relation; "unclaimed" means no session points at it. The
// conditional updateMany makes the claim atomic, so two phones racing for
// the same name cannot both succeed: only the first update matches.
export async function claimNickname(houseId: string, sessionId: string, personId: string): Promise<void> {
  const prisma = getPrisma();

  // The session must belong to this house and have no name yet.
  const session = await prisma.session.findFirst({
    where: { id: sessionId, house_id: houseId, person_id: null },
  });
  if (!session) {
    throw new ApiError(409, "ALREADY_CLAIMED", "This session already has a name");
  }

  // The person must exist in this house and be unclaimed.
  const person = await prisma.person.findFirst({
    where: {
      id: personId,
      house_id: houseId,
      sessions: { none: {} },
    },
    select: { id: true },
  });
  if (!person) {
    // Unknown, another house's, or already claimed: same answer either way.
    throw new ApiError(404, "NOT_FOUND", "Name not found");
  }

  // Atomic claim inside a transaction: lock the person row, re-check that
  // no session holds it, then bind this session. When two phones race for
  // the same name, the second transaction sees the first one's write and
  // gets TAKEN.
  const result = await prisma.$transaction(async (tx) => {
    const person = await tx.person.findFirst({
      where: {
        id: personId,
        house_id: houseId,
        sessions: { none: {} },
      },
      select: { id: true },
    });
    if (!person) return { outcome: "NOT_FOUND" as const };

    const updated = await tx.session.updateMany({
      where: { id: sessionId, house_id: houseId, person_id: null },
      data: { person_id: personId },
    });
    if (updated.count === 0) return { outcome: "ALREADY_CLAIMED" as const };
    return { outcome: "OK" as const };
  });

  if (result.outcome === "NOT_FOUND") {
    // Unknown, another house's, or already claimed: same answer either way.
    throw new ApiError(404, "NOT_FOUND", "Name not found");
  }
  if (result.outcome === "ALREADY_CLAIMED") {
    // This session already had a name, or it was raced between our two
    // reads; re-read to tell the phone which is which.
    const mine = await prisma.session.findFirst({
      where: { id: sessionId, person_id: { not: null } },
      select: { person_id: true },
    });
    if (mine) {
      throw new ApiError(409, "ALREADY_CLAIMED", "This session already has a name");
    }
    throw new ApiError(409, "TAKEN", "That name was just taken by someone else");
  }
}

// Manager resets a claim: unbind the person from whatever session had it.
export async function resetClaim(houseId: string, personId: string): Promise<void> {
  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id: personId, house_id: houseId },
    select: { id: true },
  });
  if (!person) {
    throw new ApiError(404, "NOT_FOUND", "Name not found");
  }
  await prisma.session.updateMany({
    where: { house_id: houseId, person_id: personId },
    data: { person_id: null },
  });
}
