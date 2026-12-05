// Full setup state for the settings screen. Manager only. Also sends the
// current month and this month's rent bill amount, which the settings
// rent preview uses as its default.
import { NextResponse } from "next/server";
import { errorResponse, ApiError } from "@/server/api";
import { listSetup } from "@/server/setup";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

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

    // This month's rent bill, if there is one: the rent preview default.
    const month = currentMonth();
    const rentBill = await prisma.bill.findFirst({
      where: { house_id: session.houseId, month, type: "rent" },
      select: { amount_sen: true },
    });

    return NextResponse.json({
      places,
      people: people.map((p) => ({ ...p, claimed: claimedIds.has(p.id) })),
      occupancies,
      adjustments,
      fees,
      house: { name: house?.name, rounding: house?.rounding },
      currentMonth: month,
      rentAmountSen: rentBill?.amount_sen ?? null,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
