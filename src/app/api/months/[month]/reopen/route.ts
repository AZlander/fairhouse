// POST /api/months/[month]/reopen: manager reopens a closed month. The
// old frozen report is kept in audit_event; the month is recalculated.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { reopenMonth } from "@/server/months";
import { readSession } from "@/server/sessions";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ month: string }> }
) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const { month } = await params;
    await reopenMonth(session.houseId, session.id, month);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
