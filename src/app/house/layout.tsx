// House layout: shows the demo banner when the session's house is a
// demo, plus the view-as switch for demo managers.
import { connection } from "next/server";
import { readSession } from "@/server/sessions";
import { isDemoHouse } from "@/server/demo";
import { getPrisma } from "@/server/db";
import DemoBanner from "./DemoBanner";

export const instant = false;

export default async function HouseLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const session = await readSession();

  if (!session) {
    return <>{children}</>;
  }

  const demo = await isDemoHouse(session.houseId);
  if (!demo) {
    return <>{children}</>;
  }

  // View-as options: the demo people.
  const prisma = getPrisma();
  const people = await prisma.person.findMany({
    where: { house_id: session.houseId },
    orderBy: { sort: "asc" },
    select: { id: true, nickname: true },
  });

  // The demo manager's own person (the first manager session's binding):
  // the "Back to manager" target.
  const managerSession = await prisma.session.findFirst({
    where: { house_id: session.houseId, is_manager: true, id: { not: session.id } },
    select: { person_id: true },
  });
  const managerPersonId =
    managerSession?.person_id ??
    (session.isManager ? session.personId : null);

  return (
    <div>
      <DemoBanner
        people={people.map((p) => ({ id: p.id, nickname: p.nickname }))}
        currentPersonId={session.personId}
        isManager={session.isManager}
        managerPersonId={managerPersonId}
      />
      {children}
    </div>
  );
}
