import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { occupancyInput, setOccupancy } from "@/server/setup";
import { readSession } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = occupancyInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a person, a place and a month" },
        { status: 400 }
      );
    }
    const { occupancy, needsReview } = await setOccupancy(session.houseId, parsed.data);
    return NextResponse.json({ id: occupancy.id, needsReview });
  } catch (e) {
    return errorResponse(e);
  }
}
