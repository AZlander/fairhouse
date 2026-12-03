// Month report from SYSTEM_DESIGN.md 5.5. The report uses STORED share
// amounts and lines (bill_share rows); it only adds them up with fees and
// payments. Shares are computed once when a bill is saved or recalculated,
// so the number and its "Why" lines always match. Never recompute here.
import type {
  Fee,
  Line,
  Payment,
  Person,
  Report,
  ReportInput,
} from "./types";

export type StoredShare = {
  billId: string;
  billLabel: string;
  billType: string;
  personId: string;
  amountSen: number;
  lines: Line[];
};

export type ReportContext = {
  people: Person[];
  storedShares: StoredShare[];
  surplusSen: number;
};

export function buildReport(
  input: ReportInput,
  context: ReportContext
): Report {
  const { bills, fees, payments } = input;
  const { people, storedShares, surplusSen } = context;

  const sharesByPerson = new Map<string, number>();
  for (const share of storedShares) {
    sharesByPerson.set(
      share.personId,
      (sharesByPerson.get(share.personId) ?? 0) + share.amountSen
    );
  }

  const feesByPerson = new Map<string, number>();
  const feeLinesByPerson = new Map<
    string,
    Array<{ label: string; amountSen: number }>
  >();
  for (const fee of fees) {
    feesByPerson.set(
      fee.personId,
      (feesByPerson.get(fee.personId) ?? 0) + fee.amountSen
    );
    const list = feeLinesByPerson.get(fee.personId) ?? [];
    list.push({ label: fee.label, amountSen: fee.amountSen });
    feeLinesByPerson.set(fee.personId, list);
  }

  const paidByPerson = new Map<string, number>();
  for (const payment of payments) {
    paidByPerson.set(
      payment.personId,
      (paidByPerson.get(payment.personId) ?? 0) + payment.amountSen
    );
  }

  const personReports = people.map((p) => {
    const shareTotal = sharesByPerson.get(p.id) ?? 0;
    const feeTotal = feesByPerson.get(p.id) ?? 0;
    const paid = paidByPerson.get(p.id) ?? 0;
    return {
      personId: p.id,
      dueSen: shareTotal + feeTotal,
      paidSen: paid,
      balanceSen: shareTotal + feeTotal - paid,
      feeLines: feeLinesByPerson.get(p.id) ?? [],
    };
  });

  const billsTotal = bills.reduce(
    (sum, b: { amountSen: number }) => sum + b.amountSen,
    0
  );
  const sharesTotal = [...sharesByPerson.values()].reduce(
    (sum, s) => sum + s,
    0
  );
  const feesTotal = [...feesByPerson.values()].reduce((sum, f) => sum + f, 0);
  const collected = [...paidByPerson.values()].reduce((sum, p) => sum + p, 0);

  return {
    ok: true,
    people: personReports,
    house: {
      billsTotalSen: billsTotal,
      sharesTotalSen: sharesTotal,
      feesTotalSen: feesTotal,
      surplusSen,
      collectedSen: collected,
    },
  };
}
