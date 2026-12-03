// PUT /api/swap-rounds/[id]/choice: a claimed person saves their pick,
// only while the round is open. One choice per person per round,
// changeable until close. Picking your own place = happy with it.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { saveChoice } from "@/server/swap";
import { readSession } from "@/server/sessions";

const bodySchema = z.object({ placeId: z.string().min(1) });

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.personId) {
      throw new ApiError(403, "NO_NAME", "Pick your name first");
    }

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a place" },
        { status: 400 }
      );
    }

    const { id } = await params;
    await saveChoice(session.houseId, id, session.personId, parsed.data.placeId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
