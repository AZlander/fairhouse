// Month close and reopen (section 5.8). Closing freezes the report JSON
// in house_month; closed months are never recalculated. Reopening keeps
// the old report in audit_event and recalculates. Both are always logged.
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "./db";
import { ApiError } from "./api";
import { recalculateOpenLiveMonths } from "./bills";
import { getMonthReport, type MonthReportView } from "./report";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const monthInput = z.object({ month: monthSchema });

export async function closeMonth(houseId: string, sessionId: string, month: string) {
  const parsed = monthSchema.safeParse(month);
  if (!parsed.success) {
    throw new ApiError(400, "INVALID", "Pick a month to close");
  }
  month = parsed.data;

  const prisma = getPrisma();

  const existing = await prisma.house_month.findFirst({
    where: { house_id: houseId, month },
  });
  if (existing?.status === "closed") {
    throw new ApiError(409, "MONTH_CLOSED", "This month is already closed");
  }

  // Warn (UI) if anyone is unpaid; closing is still allowed. The API does
  // not block, the manager confirms on the screen.
  const view = await getMonthReport(houseId, month, null, true);
  // The frozen copy must carry its own closed state, so reading it back
  // reports closed, not the open status it had when built.
  const frozen: typeof view = {
    ...view,
    status: "closed",
    closedAt: new Date().toISOString(),
    payments: [],
  };

  return prisma.$transaction(async (tx) => {
    const record = await tx.house_month.upsert({
      where: {
        house_id_month: { house_id: houseId, month },
      },
      create: {
        house_id: houseId,
        month,
        source: "live",
        status: "closed",
        closed_at: new Date(),
        report: frozen as unknown as object,
      },
      update: {
        status: "closed",
        closed_at: new Date(),
        report: frozen as unknown as object,
      },
    });

    await tx.audit_event.create({
      data: {
        house_id: houseId,
        month,
        session_id: sessionId,
        action: "month_close",
        before: Prisma.DbNull,
        after: { month, status: "closed" },
      },
    });

    return { record, unpaid: view.unpaid };
  });
}

export async function reopenMonth(houseId: string, sessionId: string, month: string) {
  const parsed = monthSchema.safeParse(month);
  if (!parsed.success) {
    throw new ApiError(400, "INVALID", "Pick a month to reopen");
  }
  month = parsed.data;

  const prisma = getPrisma();

  const existing = await prisma.house_month.findFirst({
    where: { house_id: houseId, month },
  });
  if (!existing || existing.status !== "closed") {
    throw new ApiError(409, "MONTH_OPEN", "This month is not closed");
  }

  // Keep the old frozen report in audit_event.
  await prisma.audit_event.create({
    data: {
      house_id: houseId,
      month,
      session_id: sessionId,
      action: "month_reopen",
      before: (existing.report as object | null) ?? Prisma.DbNull,
      after: { month, status: "open" },
    },
  });

  await prisma.house_month.update({
    where: { id: existing.id },
    data: {
      status: "open",
      closed_at: null,
      report: Prisma.DbNull,
    },
  });

  // Recalculate: the month is open again.
  await recalculateOpenLiveMonths(houseId);

  // Show "Reopened on <date>": store the reopen date on the record note.
  await prisma.house_month.update({
    where: { id: existing.id },
    data: { note: `Reopened on ${new Date().toISOString()}` },
  });

  return { ok: true };
}

export async function getMonthStatus(houseId: string, month: string) {
  const prisma = getPrisma();
  const hm = await prisma.house_month.findFirst({
    where: { house_id: houseId, month },
    select: { status: true, closed_at: true, note: true },
  });
  return hm;
}

// Guard used by bill and payment writes (fees are exempt per design: a
// fee can span months; closed months read from the frozen copy).
export async function assertMonthOpen(houseId: string, month: string) {
  const prisma = getPrisma();
  const hm = await prisma.house_month.findFirst({
    where: { house_id: houseId, month },
    select: { status: true },
  });
  if (hm?.status === "closed") {
    throw new ApiError(409, "MONTH_CLOSED", "This month is closed");
  }
}

export type { MonthReportView };
