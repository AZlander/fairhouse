// Full setup state for the settings screen. Manager only.
import { NextResponse } from "next/server";
import { errorResponse, ApiError } from "@/server/api";
import { listSetup } from "@/server/setup";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";

export async function GET() {
  try {
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const { places, people, occupancies, adjustments, fees, house } =
      await listSetup(session.houseId);

    const prisma = getPrisma();
    const claimed = await prisma.session.findMany({
      where: { house_id: session.houseId, person_id: { not: null } },
      select: { person_id: true },
    });
    const claimedIds = new Set(claimed.map((c) => c.person_id));

    return NextResponse.json({
      places,
      people: people.map((p) => ({ ...p, claimed: claimedIds.has(p.id) })),
      occupancies,
      adjustments,
      fees,
      house: { name: house?.name, rounding: house?.rounding },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
