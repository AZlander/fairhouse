// GET /api/report?month=YYYY-MM (section 8). The house comes from the
// session; visibility is enforced inside the service (5.8).
import { NextResponse } from "next/server";
import { errorResponse, ApiError } from "@/server/api";
import { getMonthReport, monthParam } from "@/server/report";
import { readSession } from "@/server/sessions";
import { refuseUnclaimed } from "@/server/policy";

export async function GET(request: Request) {
  try {
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    // Link holders without a name cannot see any report (section 5.8).
    refuseUnclaimed(session);

    const month = new URL(request.url).searchParams.get("month") ?? "";
    const parsed = monthParam.safeParse(month);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a month first" },
        { status: 400 }
      );
    }

    const view = await getMonthReport(
      session.houseId,
      parsed.data,
      session.personId,
      session.isManager
    );
    return NextResponse.json(view);
  } catch (e) {
    return errorResponse(e);
  }
}
