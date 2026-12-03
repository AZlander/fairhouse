// PATCH /api/months/[month]: manager updates a recorded month (note,
// complete flag, more payments). GET: month detail for recorded months.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { getRecordedMonth, updateRecordedMonth, recordedMonthPatch } from "@/server/history";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ month: string }> }
) {
  try {
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.personId && !session.isManager) {
      throw new ApiError(403, "NO_NAME", "Pick your name first");
    }
    const { month } = await params;

    // Visibility (5.8): individual amounts only with an occupancy.
    const prisma = getPrisma();
    let hasOccupancy = false;
    if (session.personId) {
      hasOccupancy = !!(await prisma.occupancy.findFirst({
        where: {
          house_id: session.houseId,
          person_id: session.personId,
          from_month: { lte: month },
          OR: [{ to_month: null }, { to_month: { gte: month } }],
        },
      }));
    }

    const view = await getRecordedMonth(
      session.houseId,
      month,
      session.isManager || hasOccupancy
    );
    return NextResponse.json(view);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ month: string }> }
) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = recordedMonthPatch.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Check the amounts and flags" },
        { status: 400 }
      );
    }
    const { month } = await params;
    await updateRecordedMonth(session.houseId, month, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
