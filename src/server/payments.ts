// Payments service (section 5.5/5.8). Person-to-manager transfers happen
// outside the app; we only record that an amount was paid. Never ask for
// or store bank, DuitNow or receipt details. Closed months reject writes.
import { z } from "zod";
import { getPrisma } from "./db";
import { ApiError } from "./api";
import { assertMonthOpen } from "./months";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const paymentInput = z.object({
  month: monthSchema,
  personId: z.string().min(1),
  amountSen: z.number().int().positive().max(1_000_000_000),
});

export type PaymentInput = z.infer<typeof paymentInput>;

async function monthClosed(houseId: string, month: string): Promise<boolean> {
  const prisma = getPrisma();
  const hm = await prisma.house_month.findFirst({
    where: { house_id: houseId, month },
    select: { status: true },
  });
  return hm?.status === "closed";
}

export async function markPaid(
  houseId: string,
  sessionId: string,
  input: PaymentInput
) {
  const prisma = getPrisma();
  await assertMonthOpen(houseId, input.month);

  const person = await prisma.person.findFirst({
    where: { id: input.personId, house_id: houseId },
    select: { id: true },
  });
  if (!person) throw new ApiError(404, "NOT_FOUND", "Person not found");

  if (await monthClosed(houseId, input.month)) {
    throw new ApiError(409, "MONTH_CLOSED", "This month is closed");
  }

  const payment = await prisma.payment.create({
    data: {
      house_id: houseId,
      month: input.month,
      person_id: input.personId,
      amount_sen: input.amountSen,
      marked_by_session: sessionId,
    },
  });
  return payment.id;
}

export async function undoPayment(houseId: string, paymentId: string) {
  const prisma = getPrisma();
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, house_id: houseId },
    select: { id: true, month: true },
  });
  if (!payment) throw new ApiError(404, "NOT_FOUND", "Payment not found");

  if (await monthClosed(houseId, payment.month)) {
    throw new ApiError(409, "MONTH_CLOSED", "This month is closed");
  }

  await prisma.payment.delete({ where: { id: paymentId } });
}

export async function listPayments(houseId: string, month: string) {
  const prisma = getPrisma();
  return prisma.payment.findMany({
    where: { house_id: houseId, month },
    orderBy: { marked_at: "asc" },
  });
}
