import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { deletePlace } from "@/server/setup";
import { readSession } from "@/server/sessions";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ placeId: string }> }
) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const { placeId } = await params;
    await deletePlace(session.houseId, placeId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
