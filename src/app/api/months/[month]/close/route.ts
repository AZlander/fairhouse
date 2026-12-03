// POST /api/months/[month]/close: manager closes a month. The API returns
// the unpaid list; the UI warns before confirming.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { closeMonth } from "@/server/months";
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
    const result = await closeMonth(session.houseId, session.id, month);
    return NextResponse.json({ ok: true, unpaid: result.unpaid });
  } catch (e) {
    return errorResponse(e);
  }
}
