// Month detail (5.8): the full report for live/closed months (reuses the
// report screen's API), and the recorded-month view for recorded ones.
import { connection } from "next/server";
import Link from "next/link";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";
import { getRecordedMonth } from "@/server/history";
import { getMonthReport } from "@/server/report";
import ReportScreen from "./ReportScreen";
import RecordedScreen from "./RecordedScreen";

export const instant = false;

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

export default async function MonthDetailPage({
  params,
}: {
  params: Promise<{ month: string }>;
}) {
  await connection();
  const session = await readSession();
  if (!session) {
    return (
      <main className="mx-auto w-full max-w-md px-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">History</h1>
        <p className="mt-4 text-secondary-text">Open your house link first.</p>
      </main>
    );
  }

  const { month } = await params;

  const prisma = getPrisma();
  const hm = await prisma.house_month.findFirst({
    where: { house_id: session.houseId, month },
  });

  // Visibility (5.8): individual amounts only with an occupancy.
  let hasOccupancy = false;
  if (session.personId) {
    hasOccupancy = !!(await prisma.occupancy.findFirst({
      where: {
        house_id: session.houseId,
        person_id: session.personId,
        from_month: { lte: month },
        OR: [{ to_month: null }, { to_month: { gte: month } }],
      },
    }));
  }

  if (hm?.source === "recorded") {
    const view = await getRecordedMonth(
      session.houseId,
      month,
      session.isManager || hasOccupancy
    );
    return <RecordedScreen view={view} isManager={session.isManager} />;
  }

  // Live or closed: the full report.
  const view = await getMonthReport(
    session.houseId,
    month,
    session.personId,
    session.isManager
  );
  void rm;
  return <ReportScreen view={view} />;
}
