import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { findHouseIdByRecoveryCode, recoverManagerSession } from "@/server/houses";
import { tooManyAttempts } from "@/server/rate-limit";
import { createSession, setSessionCookie } from "@/server/sessions";
import { getPrisma } from "@/server/db";
import { hashToken } from "@/server/crypto";

const bodySchema = z.object({ recoveryCode: z.string().min(1).max(200) });

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    // Railway's proxy appends entries; the rightmost is the real client.
    const ip =
      request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "unknown";
    if (tooManyAttempts(`recover:${ip}`, 10, 15 * 60 * 1000)) {
      throw new ApiError(429, "TOO_MANY", "Too many attempts. Try again later.");
    }

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Enter the recovery code" },
        { status: 400 }
      );
    }

    const houseId = await findHouseIdByRecoveryCode(parsed.data.recoveryCode);
    if (!houseId) {
      throw new ApiError(404, "NOT_FOUND", "That code does not match any house");
    }

    const sessionToken = await createSession(houseId, true);
    await setSessionCookie(sessionToken);

    // The manager keeps their name: it moves from the old phone onto this
    // new session, with old bindings cleared in the same transaction.
    const prisma = getPrisma();
    const session = await prisma.session.findUnique({
      where: { token_hash: hashToken(sessionToken) },
      select: { id: true },
    });
    if (session) {
      await recoverManagerSession(houseId, session.id);
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
