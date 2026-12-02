import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { createFee, feeInput } from "@/server/setup";
import { readSession } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = feeInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a person, a label, an amount and a month" },
        { status: 400 }
      );
    }
    const fee = await createFee(session.houseId, parsed.data);
    return NextResponse.json({ id: fee.id });
  } catch (e) {
    return errorResponse(e);
  }
}
