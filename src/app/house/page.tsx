// House home (section 7): month picker and a simple home. Totals come on
// 5 Dec. Shows the house name, who you are, and links to the main areas.
import { connection } from "next/server";
import Link from "next/link";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";
import { buttonVariants } from "@/components/ui/button";

export const instant = false;

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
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
  const [house, person] = await Promise.all([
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
  ]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">{house?.name ?? "House"}</h1>
      <p className="mt-2 text-secondary-text">
        {person ? `You are ${person.nickname}` : "You have not picked a name yet"}
        {session.isManager ? " (manager)" : ""}
      </p>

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
            className="h-12 rounded-md border border-hairline bg-card px-3 text-base"
          />
          <button
            type="submit"
            className="h-12 rounded-md border border-hairline px-4 text-base font-medium active:bg-muted"
          >
            Go
          </button>
        </form>
      </div>

      <nav className="mt-8 space-y-3">
        <Link
          href={`/house/bills?month=${selected}`}
          className={`${buttonVariants({ variant: "outline", size: "lg" })} flex h-12 w-full items-center justify-start px-4 text-base`}
        >
          Bills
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
