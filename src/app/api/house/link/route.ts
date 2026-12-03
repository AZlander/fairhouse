// POST /api/house/link: manager replaces the house link. The new token is
// shown once; the old link stops working; existing sessions stay.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { replaceHouseLink } from "@/server/houses";
import { readSession } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const token = await replaceHouseLink(session.houseId);
    // Shown exactly once.
    return NextResponse.json({ link: `/join/\${token}` });
  } catch (e) {
    return errorResponse(e);
  }
}
