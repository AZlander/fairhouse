// Lists the house's people for the claim screen. Anyone with a session
// may read names; which are claimed is visible so people can pick.
import { NextResponse } from "next/server";
import { errorResponse, ApiError } from "@/server/api";
import { getPrisma } from "@/server/db";
import { readSession } from "@/server/sessions";

export async function GET() {
  try {
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");

    const prisma = getPrisma();
    const people = await prisma.person.findMany({
      where: { house_id: session.houseId },
      orderBy: { sort: "asc" },
      select: { id: true, nickname: true, active: true },
    });
    const claimed = await prisma.session.findMany({
      where: { house_id: session.houseId, person_id: { not: null } },
      select: { person_id: true },
    });
    const claimedIds = new Set(claimed.map((c) => c.person_id));

    return NextResponse.json({
      people: people.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        active: p.active,
        claimed: claimedIds.has(p.id),
        mine: session.personId === p.id,
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
