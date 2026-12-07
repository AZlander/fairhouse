import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { adjustmentInput, setAdjustment } from "@/server/setup";
import { readSession } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = adjustmentInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a place, an amount and a month" },
        { status: 400 }
      );
    }
    const { adjustment, needsReview } = await setAdjustment(session.houseId, parsed.data);
    return NextResponse.json({ id: adjustment.id, needsReview });
  } catch (e) {
    return errorResponse(e);
  }
}
