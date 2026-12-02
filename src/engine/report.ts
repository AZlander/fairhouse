// Month report from SYSTEM_DESIGN.md 5.5.
import { splitBill } from "./split";
import type {
  Bill,
  EngineError,
  Fee,
  Payment,
  Person,
  Place,
  Report,
  ReportInput,
} from "./types";
import { Member } from "./types";

export type ReportContext = {
  members: Member[];
  places: Place[];
  people: Person[];
};

export function buildReport(
  input: ReportInput,
  context: ReportContext
): Report {
  const { bills, fees, payments, rounding } = input;
  const { members, places, people } = context;

  const personIds = new Set(people.map((p) => p.id));
  const sharesByPerson = new Map<string, number>();
  const linesByPerson = new Map<string, unknown[]>();
  let surplusSen = 0;
  let anyError: EngineError | null = null;

  for (const bill of bills) {
    const billMembers: Member[] = bill.members.filter((m) =>
      members.some((x) => x.personId === m.personId)
    );
    const result = splitBill({
      bill,
      members: billMembers.length > 0 ? billMembers : members,
      places,
      people,
      rounding,
    });
    if (!result.ok) {
      anyError = result.error;
      break;
    }
    for (const share of result.shares) {
      sharesByPerson.set(
        share.personId,
        (sharesByPerson.get(share.personId) ?? 0) + share.amountSen
      );
    }
    if (result.surplusSen !== undefined) {
      surplusSen += result.surplusSen;
    }
  }

  if (anyError) {
    return { ok: false, error: anyError };
  }

  const feesByPerson = new Map<string, number>();
  const feeLinesByPerson = new Map<string, Array<{ label: string; amountSen: number }>>();
  for (const fee of fees) {
    feesByPerson.set(fee.personId, (feesByPerson.get(fee.personId) ?? 0) + fee.amountSen);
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

  const personReports = [...personIds].map((personId) => {
    const shareTotal = sharesByPerson.get(personId) ?? 0;
    const feeTotal = feesByPerson.get(personId) ?? 0;
    const paid = paidByPerson.get(personId) ?? 0;
    return {
      personId,
      dueSen: shareTotal + feeTotal,
      paidSen: paid,
      balanceSen: shareTotal + feeTotal - paid,
      feeLines: feeLinesByPerson.get(personId) ?? [],
    };
  });

  const billsTotal = bills.reduce(
    (sum, b: Bill) => sum + b.amountSen,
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
