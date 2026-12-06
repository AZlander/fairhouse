// House layout: shared header (house name, "You are <name>" line,
// manager Settings gear), the fixed bottom tab bar, and the demo banner
// with the view-as switch when the session's house is a demo.
import { connection } from "next/server";
import { readSession } from "@/server/sessions";
import { isDemoHouse } from "@/server/demo";
import { getPrisma } from "@/server/db";
import DemoBanner from "./DemoBanner";
import HouseHeader from "./HouseHeader";
import HouseTabBar from "./HouseTabBar";

export const instant = false;

export default async function HouseLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const session = await readSession();

  if (!session) {
    return <>{children}</>;
  }

  const prisma0 = getPrisma();
  const houseRow = await prisma0.house.findUnique({
    where: { id: session.houseId },
    select: { name: true },
  });

  let nickname: string | null = null;
  if (session.personId) {
    const personRow = await prisma0.person.findUnique({
      where: { id: session.personId },
      select: { nickname: true },
    });
    nickname = personRow?.nickname ?? null;
  }

  const header = (
    <HouseHeader
      houseName={houseRow?.name ?? "House"}
      subline={
        nickname ? `You are ${nickname}${session.isManager ? " (manager)" : ""}` : undefined
      }
      isManager={session.isManager}
    />
  );

  const demo = await isDemoHouse(session.houseId);
  if (!demo) {
    return (
      <div className="min-h-dvh pb-14">
        {header}
        {children}
        <HouseTabBar />
      </div>
    );
  }

  const prisma = getPrisma();
  const people = await prisma.person.findMany({
    where: { house_id: session.houseId },
    orderBy: { sort: "asc" },
    select: { id: true, nickname: true },
  });

  // The session row holds the manager's own person_id (view_as only swaps
  // the read). "Back to manager" always names that person.
  const row = await prisma.session.findUnique({
    where: { id: session.id },
    select: { person_id: true, view_as: true, is_manager: true },
  });

  return (
    <div className="min-h-dvh pb-14">
      <DemoBanner
        people={people.map((p) => ({ id: p.id, nickname: p.nickname }))}
        currentPersonId={session.personId}
        isManager={session.isManager}
        managerPersonId={row?.is_manager ? row.person_id : null}
        viewingAs={row?.view_as ?? null}
      />
      {header}
      {children}
      <HouseTabBar />
    </div>
  );
}
