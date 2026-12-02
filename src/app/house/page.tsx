// Minimal /house for Part B: proves the session flow works. Part C adds
// the month picker and real content.
import { connection } from "next/server";
import Link from "next/link";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";

// Reads cookies and the database: never prerendered.
export const instant = false;

export default async function HousePage() {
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

  const prisma = getPrisma();
  const house = await prisma.house.findFirst({
    where: { id: session.houseId },
    select: { name: true },
  });
  const person = session.personId
    ? await prisma.person.findFirst({
        where: { id: session.personId, house_id: session.houseId },
        select: { nickname: true },
      })
    : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">{house?.name ?? "House"}</h1>
      <div className="rule-dotted mt-6 pt-4">
        <p className="text-secondary-text">
          {person ? `You are ${person.nickname}` : "You have not picked a name yet"}
          {session.isManager ? " · manager" : ""}
        </p>
      </div>
    </main>
  );
}
