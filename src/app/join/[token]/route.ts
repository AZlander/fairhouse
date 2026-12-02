// Section 3: opening the link sets the session cookie and redirects to
// /house, so the token is not kept in later URLs. A route handler, because
// cookies can only be set in Route Handlers or Server Actions.
import { NextResponse } from "next/server";
import { findHouseIdByLinkToken } from "@/server/houses";
import { createSession } from "@/server/sessions";
import { SESSION_COOKIE } from "@/server/sessions";

const SESSION_DAYS = 60;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const houseId = await findHouseIdByLinkToken(token);

  if (!houseId) {
    return NextResponse.redirect(
      new URL("/join/unknown", _request.url),
      { status: 302 }
    );
  }

  const sessionToken = await createSession(houseId, false);
  const response = NextResponse.redirect(new URL("/house", _request.url), {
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
