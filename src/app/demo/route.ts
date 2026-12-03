// The "Try demo" entry: creates a fresh private demo copy (a manager
// session) and redirects into the house. A route handler, because
// cookies can only be set in Route Handlers. Works with no cookies
// (a private window).
import { NextResponse } from "next/server";
import { createDemoHouse } from "@/server/demo";
import { setSessionCookie } from "@/server/sessions";

export async function GET(request: Request) {
  const { sessionToken } = await createDemoHouse();
  const url = process.env.APP_URL ?? "http://localhost:3000";
  const response = NextResponse.redirect(new URL("/house", url.replace(/\/$/, "")), {
    status: 302,
  });
  response.cookies.set("fh_session", sessionToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
  return response;
}
