import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { createPerson, personInput } from "@/server/setup";
import { readSession } from "@/server/sessions";

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = personInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Give the person a name" },
        { status: 400 }
      );
    }
    const person = await createPerson(session.houseId, parsed.data);
    return NextResponse.json({ id: person.id, nickname: person.nickname });
  } catch (e) {
    return errorResponse(e);
  }
}
