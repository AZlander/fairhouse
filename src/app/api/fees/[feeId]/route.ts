import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { deleteFee } from "@/server/setup";
import { readSession } from "@/server/sessions";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ feeId: string }> }
) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const { feeId } = await params;
    await deleteFee(session.houseId, feeId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
