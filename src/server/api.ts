// API helpers: typed error responses (section 8), Origin check on writes.
import { NextResponse } from "next/server";

export class ApiError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 429,
    public code: string,
    public message: string
  ) {
    super(message);
  }
}

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof ApiError) {
    return NextResponse.json(
      { error: e.code, message: e.message },
      { status: e.status }
    );
  }
  // Never leak internal details.
  console.error("api error:", e);
  return NextResponse.json({ error: "INTERNAL", message: "Something went wrong" }, { status: 500 });
}

// Every write must come from this site's own origin.
export function checkOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // same-origin GET-like tools and health checks
  const host = request.headers.get("host");
  if (!host) throw new ApiError(403, "FORBIDDEN", "Not allowed");
  try {
    if (new URL(origin).host !== host) {
      throw new ApiError(403, "FORBIDDEN", "Not allowed");
    }
  } catch {
    throw new ApiError(403, "FORBIDDEN", "Not allowed");
  }
}
