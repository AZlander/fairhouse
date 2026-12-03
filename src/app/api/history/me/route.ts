// GET /api/history/me: one person's due and paid per month. Recorded
// months show paid only. Only months with an occupancy.
import { NextResponse } from "next/server";
import { errorResponse, ApiError } from "@/server/api";
import { getMyHistory } from "@/server/history";
import { readSession } from "@/server/sessions";

export async function GET() {
  try {
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.personId) {
      throw new ApiError(403, "NO_NAME", "Pick your name first");
    }

    const history = await getMyHistory(session.houseId, session.personId);
    return NextResponse.json({ history });
  } catch (e) {
    return errorResponse(e);
  }
}
