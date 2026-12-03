// Section 3: opening the link sets the session cookie and redirects to
// /house, so the token is not kept in later URLs. A route handler, because
// cookies can only be set in Route Handlers or Server Actions.
import { NextResponse } from "next/server";
import { findHouseIdByLinkToken, LINK_ATTEMPT_LIMIT, LINK_WINDOW_MS } from "@/server/houses";
import { createSession } from "@/server/sessions";
import { SESSION_COOKIE } from "@/server/sessions";
import { tooManyAttempts } from "@/server/rate-limit";
import { ApiError } from "@/server/api";

const SESSION_DAYS = 60;

// Redirects are built from APP_URL (the known public origin), not from
// forwarded headers, so a spoofed Host cannot steer a redirect.
function publicOrigin(): string {
  const url = process.env.APP_URL;
  if (!url) throw new ApiError(429, "TOO_MANY", "Try again later");
  return url.replace(/\/$/, "");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  // Rate-limit by client IP. Railway's proxy appends entries, so the
  // rightmost X-Forwarded-For entry is the real client.
  const ip =
    request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "unknown";
  if (tooManyAttempts(`join:${ip}`, LINK_ATTEMPT_LIMIT, LINK_WINDOW_MS)) {
    return NextResponse.json(
      { error: "TOO_MANY", message: "Too many attempts. Try again later." },
      { status: 429 }
    );
  }

  const { token } = await params;
  const houseId = await findHouseIdByLinkToken(token);
  const origin = publicOrigin();

  if (!houseId) {
    return NextResponse.redirect(new URL("/join/unknown", origin), {
      status: 302,
    });
  }

  const sessionToken = await createSession(houseId, false);
  const response = NextResponse.redirect(new URL("/house", origin), {
    status: 302,
  });
  response.cookies.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return response;
}
