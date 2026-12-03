// POST /api/swap-rounds (manager, opens a round) and GET ?month= (claimed
// name or manager required, like the report).
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { getSwapRoundView, listRounds, openSwapRound, swapRoundInput } from "@/server/swap";
import { readSession } from "@/server/sessions";
import { refuseUnclaimed } from "@/server/policy";

export async function GET(request: Request) {
  try {
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    refuseUnclaimed(session);

    const month = new URL(request.url).searchParams.get("month") ?? "";
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a month first" },
        { status: 400 }
      );
    }

    const rounds = await listRounds(session.houseId, month);
    const views = await Promise.all(
      rounds.map((r) => getSwapRoundView(session.houseId, r.id, session.personId))
    );
    return NextResponse.json({ rounds: views });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = swapRoundInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Pick a month for the swap check" },
        { status: 400 }
      );
    }

    const round = await openSwapRound(session.houseId, parsed.data.month, []);
    return NextResponse.json({ id: round.id, number: round.number });
  } catch (e) {
    return errorResponse(e);
  }
}
