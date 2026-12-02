import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin } from "@/server/api";
import { createHouse } from "@/server/houses";
import { createSession, setSessionCookie } from "@/server/sessions";

const bodySchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Enter a house name" },
        { status: 400 }
      );
    }

    // Creating a house makes the creator's session a manager session.
    const { houseId, linkToken, recoveryCode } = await createHouse(parsed.data.name);
    const sessionToken = await createSession(houseId, true);
    await setSessionCookie(sessionToken);

    // The link and recovery code are shown exactly once.
    return NextResponse.json({
      link: `/join/${linkToken}`,
      recoveryCode,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
