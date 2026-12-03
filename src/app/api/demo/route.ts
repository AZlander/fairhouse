// POST /api/demo: creates a fresh private demo copy with a manager
// session. Rate-limited per IP (rightmost X-Forwarded-For).
import { NextResponse } from "next/server";
import { errorResponse, ApiError } from "@/server/api";
import { createDemoHouse } from "@/server/demo";
import { tooManyAttempts } from "@/server/rate-limit";
import { SESSION_COOKIE, setSessionCookie } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "unknown";
    if (tooManyAttempts(`demo:${ip}`, 5, 60 * 60 * 1000)) {
      throw new ApiError(429, "TOO_MANY", "Too many demos from this network. Try again later.");
    }

    const { sessionToken } = await createDemoHouse();
    await setSessionCookie(sessionToken);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
