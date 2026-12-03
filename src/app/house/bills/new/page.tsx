// New bill page: loads the house's people, defaults everyone selected.
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";
import BillEditor from "../BillEditor";

export const instant = false;

export default async function NewBillPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  await connection();
  const session = await readSession();
  if (!session) redirect("/");
  if (!session.isManager) redirect("/house");

  const { month } = await searchParams;
  const monthValue = month && /^\d{4}-\d{2}$/.test(month) ? month : "";

  const prisma = getPrisma();
  const people = await prisma.person.findMany({
    where: { house_id: session.houseId },
    orderBy: { sort: "asc" },
    select: { id: true, nickname: true, active: true },
  });
  const nicknames: Record<string, string> = {};
  for (const p of people) nicknames[p.id] = p.nickname;

  return (
    <BillEditor
      mode="new"
      initial={{
        month: monthValue,
        type: "rent",
        label: "",
        amount: "",
        method: "equal",
        memberIds: [],
        config: {},
      }}
      people={people}
      nicknames={nicknames}
      allSelected={people.filter((p) => p.active).map((p) => p.id)}
    />
  );
}
