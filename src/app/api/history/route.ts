// GET /api/history: months list. House totals for everyone; labels from
// 5.8. Requires a claimed name (or manager).
import { NextResponse } from "next/server";
import { errorResponse, ApiError } from "@/server/api";
import { listMonths } from "@/server/history";
import { readSession } from "@/server/sessions";
import { refuseUnclaimed } from "@/server/policy";

export async function GET() {
  try {
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    refuseUnclaimed(session);

    const months = await listMonths(session.houseId);
    return NextResponse.json({ months });
  } catch (e) {
    return errorResponse(e);
  }
}
