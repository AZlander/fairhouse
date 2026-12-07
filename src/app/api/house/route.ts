import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { deleteHouse, updateRounding } from "@/server/setup";
import { clearSessionCookie, readSession } from "@/server/sessions";

const patchSchema = z.object({
  rounding: z.enum(["exact", "up5"]),
});

export async function PATCH(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Rounding must be exact or up5" },
        { status: 400 }
      );
    }
    const { needsReview } = await updateRounding(session.houseId, parsed.data.rounding);
    return NextResponse.json({ ok: true, needsReview });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    await deleteHouse(session.houseId);
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
