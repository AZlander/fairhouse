import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { claimNickname } from "@/server/houses";
import { readSession } from "@/server/sessions";

const bodySchema = z.object({ personId: z.string().min(1).max(60) });

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a name" },
        { status: 400 }
      );
    }

    await claimNickname(session.houseId, session.id, parsed.data.personId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
