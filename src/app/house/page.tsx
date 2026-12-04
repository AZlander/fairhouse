// House home (section 7): month picker, my total as the hero number,
// links to the main areas. Totals come from the report service, which
// gets them from src/engine.
import { connection } from "next/server";
import Link from "next/link";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";
import { getMyMonthTotal } from "@/server/report";
import { hasOpenRound } from "@/server/swap";
import { buttonVariants } from "@/components/ui/button";

export const instant = false;

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function rm(sen: number): string {
  return `RM${(sen / 100).toFixed(2)}`;
}

export default async function HousePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  await connection();
  const session = await readSession();

  if (!session) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-start justify-center px-6">
        <h1 className="text-2xl font-semibold">No house on this phone</h1>
        <p className="mt-3 text-secondary-text">
          Open the house link you were sent, or recover manager access.
        </p>
        <Link href="/recover" className="mt-6 underline">
          Manager recovery
        </Link>
      </main>
    );
  }

  const { month } = await searchParams;
  const selected = month && /^\d{4}-\d{2}$/.test(month) ? month : currentMonth();

  const prisma = getPrisma();
  const [house, person, myTotal, openRoundId] = await Promise.all([
    prisma.house.findFirst({
      where: { id: session.houseId },
      select: { name: true },
    }),
    session.personId
      ? prisma.person.findFirst({
          where: { id: session.personId, house_id: session.houseId },
          select: { nickname: true },
        })
      : Promise.resolve(null),
    session.personId
      ? getMyMonthTotal(session.houseId, selected, session.personId)
      : Promise.resolve(null),
    hasOpenRound(session.houseId, selected),
  ]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">{house?.name ?? "House"}</h1>
      <p className="mt-2 text-secondary-text">
        {person ? `You are ${person.nickname}` : "You have not picked a name yet"}
        {session.isManager ? " (manager)" : ""}
      </p>

      {/* My total for the month: the hero number is the due, status below */}
      {myTotal && (
        <div className="rule-dotted mt-8 pt-6">
          <p className="text-sm text-secondary-text">My total for {selected}</p>
          <p className="tnum mt-1 text-5xl font-semibold tracking-tight text-ink">
            {rm(myTotal.dueSen)}
          </p>
          <p className="mt-2 text-sm font-medium">
            {myTotal.dueSen === 0 ? (
              "Nothing due this month"
            ) : myTotal.balanceSen <= 0 ? (
              <span className="text-ledger">Paid</span>
            ) : myTotal.paidSen > 0 ? (
              <span className="text-amber">{rm(myTotal.balanceSen)} left to pay</span>
            ) : (
              <span className="text-amber">Not paid yet</span>
            )}
          </p>
          <Link
            href={`/house/report?month=${selected}`}
            className="mt-3 inline-block min-h-12 items-center text-base font-medium text-ledger underline"
          >
            See the report
          </Link>
        </div>
      )}

      <div className="rule-dotted mt-8 pt-6">
        <form action="/house" method="get" className="flex items-end gap-3">
          <label htmlFor="month" className="text-sm font-medium">
            Month
          </label>
          <input
            id="month"
            name="month"
            type="month"
            defaultValue={selected}
            className="h-12 min-w-0 flex-1 rounded-md border border-hairline bg-card px-3 text-base"
          />
          <button
            type="submit"
            className="h-12 shrink-0 rounded-md border border-hairline px-4 text-base font-medium active:bg-muted"
          >
            Go
          </button>
        </form>
      </div>

      {openRoundId && (
        <div className="rule-dotted mt-4 pt-4">
          <Link
            href={`/house/swap?month=${selected}`}
            className="inline-block text-base font-medium text-ledger underline"
          >
            A swap check is open — have your say
          </Link>
        </div>
      )}

      <nav className="mt-8 space-y-3">
        <Link
          href={`/house/bills?month=${selected}`}
          className={`${buttonVariants({ variant: "outline", size: "lg" })} flex h-12 w-full items-center justify-start px-4 text-base`}
        >
          Bills
        </Link>
        <Link
          href={`/house/report?month=${selected}`}
          className={`${buttonVariants({ variant: "outline", size: "lg" })} flex h-12 w-full items-center justify-start px-4 text-base`}
        >
          Report
        </Link>
        <Link
          href={`/house/swap?month=${selected}`}
          className={`${buttonVariants({ variant: "outline", size: "lg" })} flex h-12 w-full items-center justify-start px-4 text-base`}
        >
          Swap check
        </Link>
        {session.personId === null && (
          <Link
            href="/house/claim"
            className={`${buttonVariants({ size: "lg" })} flex h-12 w-full items-center justify-start px-4 text-base`}
          >
            Pick my name
          </Link>
        )}
        {session.isManager && (
          <Link
            href="/house/settings"
            className={`${buttonVariants({ variant: "outline", size: "lg" })} flex h-12 w-full items-center justify-start px-4 text-base`}
          >
            Settings
          </Link>
        )}
      </nav>
    </main>
  );
}
