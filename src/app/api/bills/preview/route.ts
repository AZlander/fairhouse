// Live preview of everyone's share before saving (section 8). Manager only.
import { NextResponse } from "next/server";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { billInput, previewBill } from "@/server/bills";
import { readSession } from "@/server/sessions";
import { formatLines } from "@/engine/format";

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

    const { result, ctx } = await previewBill(session.houseId, parsed.data);

    // Place labels for the "Why?" lines.
    const prisma = (await import("@/server/db")).getPrisma();
    const places = await prisma.place.findMany({
      where: { house_id: session.houseId },
      select: { id: true, label: true },
    });
    const labels: Record<string, string> = {};
    for (const p of places) labels[p.id] = p.label;

    return NextResponse.json({
      shares: result.shares.map((s) => ({
        personId: s.personId,
        nickname: ctx.nicknames[s.personId] ?? s.personId,
        amountSen: s.amountSen,
        why: formatLines(s.lines, labels),
      })),
      surplusSen: result.surplusSen ?? null,
      acGapSen: result.acGapSen ?? null,
      // Negative gap: with these percentages non-AC people pay more than
      // AC people. A plain warning; saving is not blocked.
      warning:
        result.acGapSen !== undefined && result.acGapSen < 0
          ? "With these percentages, people without AC pay more than people with AC."
          : null,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
