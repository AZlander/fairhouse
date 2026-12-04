// POST /api/demo/view-as: set the demo session's viewed person, or null
// to go back to the manager view. Works ONLY in demo houses; the server
// refuses it for any house where is_demo is false.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { demoViewAs } from "@/server/demo";
import { readSession } from "@/server/sessions";

const bodySchema = z.object({ personId: z.string().min(1).nullable() });

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    // Only the demo's manager (the visitor) switches views. While already
    // viewing as someone, the session reads as a non-manager, so route
    // back through the row's own is_manager flag via the service.
    const prisma = (await import("@/server/db")).getPrisma();
    const row = await prisma.session.findUnique({ where: { id: session.id } });
    if (!row?.is_manager) {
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
