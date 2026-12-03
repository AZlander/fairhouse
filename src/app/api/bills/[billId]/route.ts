// Get, update (version-checked) and delete one bill. House-scoped.
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, checkOrigin, ApiError } from "@/server/api";
import { billInput, deleteBill, getBill, updateBill } from "@/server/bills";
import { readSession } from "@/server/sessions";
import { billDetailPolicy } from "@/server/policy";

const patchSchema = z.object({
  version: z.number().int().min(1),
  bill: billInput,
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ billId: string }> }
) {
  try {
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    // Bill detail (members and shares) is manager-only (5.8): other
    // endpoints must not leak individual amounts.
    if (!billDetailPolicy(session)) {
      throw new ApiError(403, "FORBIDDEN", "Manager only");
    }

    const { billId } = await params;
    const bill = await getBill(session.houseId, billId);
    return NextResponse.json(bill);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ billId: string }> }
) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID", message: "Check the bill and its version" },
        { status: 400 }
      );
    }

    const { billId } = await params;
    await updateBill(session.houseId, billId, parsed.data.version, parsed.data.bill);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ billId: string }> }
) {
  try {
    checkOrigin(request);
    const session = await readSession();
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "Open your house link first");
    if (!session.isManager) throw new ApiError(403, "FORBIDDEN", "Manager only");

    const { billId } = await params;
    await deleteBill(session.houseId, billId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
