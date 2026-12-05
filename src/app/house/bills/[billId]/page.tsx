// Edit bill page: loads the bill and people, manager only.
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { readSession } from "@/server/sessions";
import { getBill } from "@/server/bills";
import { getMonthStatus } from "@/server/months";
import { getPrisma } from "@/server/db";
import BillEditor from "../BillEditor";
import type { BillFormState } from "../BillEditor";

export const instant = false;

export default async function EditBillPage({
  params,
}: {
  params: Promise<{ billId: string }>;
}) {
  await connection();
  const session = await readSession();
  if (!session) redirect("/");
  if (!session.isManager) redirect("/house");

  const { billId } = await params;
  const bill = await getBill(session.houseId, billId);

  const prisma = getPrisma();
  const people = await prisma.person.findMany({
    where: { house_id: session.houseId },
    orderBy: { sort: "asc" },
    select: { id: true, nickname: true, active: true },
  });
  const nicknames: Record<string, string> = {};
  for (const p of people) nicknames[p.id] = p.nickname;

  const monthStatus = await getMonthStatus(session.houseId, bill.month);

  const config = bill.config as Record<string, unknown>;
  const initial: BillFormState = {
    month: bill.month,
    type: bill.type,
    label: bill.label,
    amount: (bill.amount_sen / 100).toString(),
    method: bill.method,
    memberIds: bill.members.map((m) => m.person_id),
    config,
  };

  return (
    <BillEditor
      mode="edit"
      billId={bill.id}
      version={bill.version}
      initial={initial}
      people={people}
      nicknames={nicknames}
      monthClosed={monthStatus?.status === "closed"}
    />
  );
}
