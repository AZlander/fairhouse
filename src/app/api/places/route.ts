import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { createPlace, placeInput } from "@/server/setup";
import { readSession } from "@/server/sessions";

async function managerSession() {
  const session = await readSession();
  if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
  if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");
  return session;
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await managerSession();
    const parsed = placeInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Give the place a name" },
        { status: 400 }
      );
    }
    const place = await createPlace(session.houseId, parsed.data);
    return NextResponse.json({ id: place.id, label: place.label, hasAc: place.has_ac });
  } catch (e) {
    return errorResponse(e);
  }
}
