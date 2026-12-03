// POST /api/months: manager adds a recorded past month. Typed-in totals
// only: bill totals and what people actually paid, saved a bit at a time.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { createRecordedMonth, recordedMonthInput } from "@/server/history";
import { readSession } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = recordedMonthInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Enter a month, the bills total and what people paid" },
        { status: 400 }
      );
    }

    await createRecordedMonth(session.houseId, session.id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
