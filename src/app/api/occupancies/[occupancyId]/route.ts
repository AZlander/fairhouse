import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { endOccupancy } from "@/server/setup";
import { readSession } from "@/server/sessions";

const bodySchema = z.object({
  toMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ occupancyId: string }> }
) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Enter a month as YYYY-MM" },
        { status: 400 }
      );
    }
    const { occupancyId } = await params;
    const { needsReview } = await endOccupancy(session.houseId, occupancyId, parsed.data.toMonth);
    return NextResponse.json({ ok: true, needsReview });
  } catch (e) {
    return errorResponse(e);
  }
}
