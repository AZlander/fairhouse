// POST /api/payments: manager marks a person as paid (full or part).
// Payment happens outside the app; only the amount is recorded.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { markPaid, paymentInput } from "@/server/payments";
import { readSession } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = paymentInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a person, a month and an amount" },
        { status: 400 }
      );
    }

    const id = await markPaid(session.houseId, session.id, parsed.data);
    return NextResponse.json({ id });
  } catch (e) {
    return errorResponse(e);
  }
}
