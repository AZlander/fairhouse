// Bills list and create. House always comes from the session.
// Privacy (5.8): a claimed name is required; non-managers see label,
// type and amount only (house totals). Members and shares are
// manager-only.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { billInput, createBill, listBills } from "@/server/bills";
import { readSession } from "@/server/sessions";
import { billsListPolicy, refuseUnclaimed } from "@/server/policy";
import { getPrisma } from "@/server/db";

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

    const bills = await listBills(session.houseId, month);

    // Non-managers: label, type, amount only — no members, no shares.
    const policy = billsListPolicy(session);
    if (!policy.allowed || !policy.includeMembers) {
      return NextResponse.json({
        bills: bills.map((b) => ({
          id: b.id,
          month: b.month,
          type: b.type,
          label: b.label,
          amountSen: b.amount_sen,
          method: b.method,
          version: b.version,
          members: [],
        })),
      });
    }

    const prisma = getPrisma();
    const people = await prisma.person.findMany({
      where: { house_id: session.houseId },
      select: { id: true, nickname: true },
    });
    const nicknames: Record<string, string> = {};
    for (const p of people) nicknames[p.id] = p.nickname;

    return NextResponse.json({
      bills: bills.map((b) => ({
        id: b.id,
        month: b.month,
        type: b.type,
        label: b.label,
        amountSen: b.amount_sen,
        method: b.method,
        version: b.version,
        members: b.shares.map((s) => nicknames[s.person_id] ?? s.person_id),
      })),
    });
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

    const parsed = billInput.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Check the bill's month, amount and members" },
        { status: 400 }
      );
    }

    const id = await createBill(session.houseId, parsed.data);
    return NextResponse.json({ id });
  } catch (e) {
    return errorResponse(e);
  }
}
