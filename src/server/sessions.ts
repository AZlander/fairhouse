// Session helpers (SYSTEM_DESIGN.md section 3). The cookie carries a random
// session token; only its SHA-256 hash is stored. The house always comes
// from the session, never from the request body.
import { cookies } from "next/headers";
import { getPrisma } from "./db";
import { generateToken, hashToken } from "./crypto";

export const SESSION_COOKIE = "fh_session";
const SESSION_DAYS = 60;

export type HouseSession = {
  id: string;
  houseId: string;
  personId: string | null;
  isManager: boolean;
  expiresAt: Date;
};

export async function readSession(): Promise<HouseSession | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const prisma = getPrisma();
  const session = await prisma.session.findUnique({
    where: { token_hash: hashToken(token) },
  });
  if (!session) return null;
  if (session.expires_at < new Date()) return null;

  let isDemo = false;
  if (session.view_as && session.is_manager) {
    const house = await prisma.house.findUnique({
      where: { id: session.house_id },
      select: { is_demo: true },
    });
    isDemo = house?.is_demo ?? false;
  }

  return sessionView(session, isDemo);
}

// Pure view of a session row: applies the demo-only view-as swap. While
// set (and the house is a demo), the session acts as the viewed person
// with isManager=false, so every manager API returns 403. person_id on
// the row stays the manager's own name. Non-demo houses ignore the field.
export function sessionView(
  session: {
    id: string;
    house_id: string;
    person_id: string | null;
    is_manager: boolean;
    view_as: string | null;
    expires_at: Date;
  },
  isDemo: boolean
): HouseSession {
  if (session.view_as && session.is_manager && isDemo) {
    return {
      id: session.id,
      houseId: session.house_id,
      personId: session.view_as,
      isManager: false,
      expiresAt: session.expires_at,
    };
  }
  return {
    id: session.id,
    houseId: session.house_id,
    personId: session.person_id,
    isManager: session.is_manager,
    expiresAt: session.expires_at,
  };
}

export async function createSession(houseId: string, isManager: boolean): Promise<string> {
  const token = generateToken();
  const prisma = getPrisma();
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({
    data: {
      house_id: houseId,
      token_hash: hashToken(token),
      is_manager: isManager,
      expires_at: expires,
    },
  });
  return token;
}

export async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}
