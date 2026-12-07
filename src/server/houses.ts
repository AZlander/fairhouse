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

// Replace the house link (section 3 step 5): a new token, the old link
// stops working, existing sessions stay.
export async function replaceHouseLink(houseId: string): Promise<string> {
  const prisma = getPrisma();
  const token = generateToken();
  await prisma.house.update({
    where: { id: houseId },
    data: { link_hash: hashToken(token) },
  });
  return token;
}

export async function findHouseIdByRecoveryCode(code: string): Promise<string | null> {
  const prisma = getPrisma();
  const house = await prisma.house.findUnique({
    where: { recovery_hash: hashToken(code) },
  });
  return house?.id ?? null;
}

// Claim binds a nickname to the session (session.person_id). A unique
// constraint on session.person_id is what makes concurrent claims safe:
// under read committed two transactions can both see the person free and
// update their own session rows, but only one insert/update can hold the
// unique person_id; the other gets a unique-violation error, which we
// translate to 409 TAKEN.
export async function claimNickname(houseId: string, sessionId: string, personId: string): Promise<void> {
  const prisma = getPrisma();

  // The session must belong to this house and have no name yet.
  const session = await prisma.session.findFirst({
    where: { id: sessionId, house_id: houseId, person_id: null },
  });
  if (!session) {
    throw new ApiError(409, "ALREADY_CLAIMED", "This session already has a name");
  }

  // The person must exist in this house.
  const person = await prisma.person.findFirst({
    where: { id: personId, house_id: houseId },
    select: { id: true },
  });
  if (!person) {
    // Unknown or another house's person: same answer either way.
    throw new ApiError(404, "NOT_FOUND", "Name not found");
  }

  try {
    const updated = await prisma.session.updateMany({
      where: { id: sessionId, house_id: houseId, person_id: null },
      data: { person_id: personId },
    });
    if (updated.count === 0) {
      // Our own read is stale: this session just claimed something.
      throw new ApiError(409, "ALREADY_CLAIMED", "This session already has a name");
    }
  } catch (e) {
    if (isUniqueViolation(e)) {
      throw new ApiError(409, "TAKEN", "This name is already taken. Ask the manager to reset it.");
    }
    throw e;
  }
}

// Postgres unique-violation (SQLSTATE 23505), surfaced by Prisma as
// PrismaClientKnownRequestError with code P2002.
function isUniqueViolation(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code?: string }).code === "P2002"
  );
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

// Recovery gives a manager session. Every OTHER manager session in the
// house is revoked — expired and unbound, a lost phone loses access —
// because payments and audit events reference them and Postgres will not
// delete a referenced session. If the manager had a name on one of them
// it moves to the new session — all in one transaction, so the unique
// constraint on session.person_id is never violated.
export async function recoverManagerSession(houseId: string, newSessionId: string): Promise<void> {
  const prisma = getPrisma();

  // The manager's name, if any, is whatever the manager's claimed session
  // holds. Find the manager's person: the one bound to a session in this
  // house whose session is a manager session... but any claimed person in
  // the house could be the manager's own name; the recovery code does not
  // know which. What we do know: the OLD manager session(s) may hold a
  // person_id. Clear person_id on all other manager sessions in this house,
  // then move the (now free) name to the new session.
  await prisma.$transaction(async (tx) => {
    const prior = await tx.session.findFirst({
      where: {
        house_id: houseId,
        is_manager: true,
        id: { not: newSessionId },
        person_id: { not: null },
      },
      select: { person_id: true },
    });

    // Revoke every other manager session: a lost phone loses access.
    // Clearing person_id frees the name for the new session below.
    await tx.session.updateMany({
      where: { house_id: houseId, is_manager: true, id: { not: newSessionId } },
      data: { expires_at: new Date(0), person_id: null },
    });

    if (!prior) return;

    // Give the manager's name to the new session.
    await tx.session.update({
      where: { id: newSessionId },
      data: { person_id: prior.person_id },
    });
  });
}
