// POST /api/demo/view-as: switch the demo session to a demo person.
// Works ONLY in demo houses; the server refuses it for any house where
// is_demo is false. The session keeps its manager right underneath.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { demoViewAs } from "@/server/demo";
import { readSession } from "@/server/sessions";

const bodySchema = z.object({ personId: z.string().min(1) });

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) {
      // Only the demo's manager (the visitor) switches views.
      throw new ApiError(403, "FORBIDDEN", "Manager only");
    }

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a person" },
        { status: 400 }
      );
    }

    await demoViewAs(session.id, parsed.data.personId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
