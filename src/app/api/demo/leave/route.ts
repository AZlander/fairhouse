// POST /api/demo/leave: exit the demo. Deletes this demo session row and
// clears the cookie, then the page goes to "/". Non-demo sessions get 403.
// The demo house is never deleted here; it expires on its own.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { demoLeave } from "@/server/demo";
import { readSession, clearSessionCookie } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");

    await demoLeave(session.id);
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
