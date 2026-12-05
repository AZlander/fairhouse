// House dashboard (section 7): the home screen. Amounts come from the
// report service via src/server/houseview — this page does no money
// maths. Housemates see their own month (total, status, bill lines with
// "Why?"), their last 3 months and an open swap round; the manager sees
// collection progress, unpaid people, this month's bills, setup
// warnings and swap status. Both get the shared month dropdown and the
// area links; Settings stays manager-only.
import { connection } from "next/server";
import Link from "next/link";
import { readSession } from "@/server/sessions";
import { getPrisma } from "@/server/db";
import { getHouseView } from "@/server/houseview";
import {
  MonthNav,
  BillLineWithWhy,
  UnpaidPerson,
  NavLink,
} from "./dashboard-parts";
import { monthLabel } from "@/lib/months";
import { rm } from "@/lib/money";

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
  const [house, person, view] = await Promise.all([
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
    session.personId || session.isManager
      ? getHouseView(session.houseId, selected, session.personId, session.isManager)
      : Promise.resolve(null),
  ]);

  const monthOpen = view?.status !== "closed";

  return (
    <main className="mx-auto w-full max-w-md px-6 pb-8 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">{house?.name ?? "House"}</h1>
      <p className="mt-2 text-secondary-text">
        {person ? `You are ${person.nickname}` : "You have not picked a name yet"}
        {session.isManager ? " (manager)" : ""}
      </p>

      {/* Shared month dropdown */}
      <div className="rule-dotted mt-8 pt-6">
        <MonthNav month={selected} />
      </div>

      {view === null ? (
        <div className="rule-dotted mt-8 pt-6">
          <p className="text-secondary-text">
            Pick your name to see your month.
          </p>
          <div className="mt-4">
            <Link
              href="/house/claim"
              className="flex h-12 w-full items-center justify-center rounded-md bg-primary text-base font-medium text-primary-foreground active:bg-primary/90"
            >
              Pick my name
            </Link>
          </div>
        </div>
      ) : session.isManager ? (
        /* ---------- Manager view ---------- */
        <>
          {/* Collected progress */}
          {view.collectedSen !== null && view.chargedSen !== null && (
            <section className="rule-dotted mt-4 pt-6">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">Collected</h2>
                <p className="tnum text-sm text-secondary-text">
                  {view.paidCount} of {view.peopleCount} paid
                </p>
              </div>
              <p className="tnum mt-2 text-3xl font-semibold tracking-tight text-ink">
                {rm(view.collectedSen)}
                <span className="text-lg text-secondary-text">
                  {" "}of {rm(view.chargedSen)}
                </span>
              </p>
              <div
                className="mt-3 h-3 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={view.chargedSen}
                aria-valuenow={view.collectedSen}
                aria-label="Collected of the total charged"
              >
                <div
                  className="h-full bg-ledger"
                  style={{
                    width: `${
                      view.chargedSen > 0
                        ? Math.min(100, (view.collectedSen / view.chargedSen) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
              <p className="mt-2 text-sm text-secondary-text">
                {view.status === "open" ? "Open, may change" : "Closed"}
              </p>
            </section>
          )}

          {/* Unpaid people */}
          {view.unpaid.length > 0 && (
            <section className="rule-dotted mt-4 pt-6">
              <h2 className="text-lg font-semibold">Not paid yet</h2>
              <ul className="mt-2">
                {view.unpaid.map((u) => (
                  <UnpaidPerson
                    key={u.personId}
                    month={selected}
                    personId={u.personId}
                    nickname={u.nickname}
                    balanceSen={u.balanceSen}
                    monthOpen={monthOpen}
                  />
                ))}
              </ul>
            </section>
          )}

          {/* This month's bills */}
          {view.billsCount !== null && (
            <section className="rule-dotted mt-4 pt-6">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">This month's bills</h2>
                {view.billsCount > 0 && (
                  <p className="tnum text-sm text-secondary-text">
                    {view.billsCount}{" "}
                    {view.billsCount === 1 ? "bill" : "bills"},{" "}
                    {rm(view.billsTotalSen ?? 0)}
                  </p>
                )}
              </div>
              {view.billsCount === 0 ? (
                <p className="mt-2 text-secondary-text">
                  No bills yet this month.
                </p>
              ) : null}
              <div className="mt-3">
                <Link
                  href={`/house/bills/new?month=${selected}`}
                  className="flex h-12 w-full items-center justify-center rounded-md bg-primary text-base font-medium text-primary-foreground active:bg-primary/90"
                >
                  Add a bill
                </Link>
              </div>
            </section>
          )}

          {/* Setup warnings */}
          {view.setupWarnings.length > 0 && (
            <section className="rule-dotted mt-4 pt-6">
              <h2 className="text-lg font-semibold">Check the setup</h2>
              <ul className="mt-2 space-y-1">
                {view.setupWarnings.map((w, i) => (
                  <li key={i} className="text-sm text-amber">
                    {w.text}
                    {w.kind === "no-rent" && (
                      <>
                        {" "}
                        <Link
                          href={`/house/bills/new?month=${selected}`}
                          className="font-medium text-ledger underline"
                        >
                          Add a rent bill
                        </Link>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              {view.setupWarnings.some((w) => w.kind === "no-room") && (
                <div className="mt-2">
                  <Link href="/house/settings" className="text-sm font-medium text-ledger underline">
                    Open settings
                  </Link>
                </div>
              )}
            </section>
          )}

          {/* Swap status */}
          {(view.swap.open || view.swap.closed) && (
            <section className="rule-dotted mt-4 pt-6">
              <h2 className="text-lg font-semibold">Swap check</h2>
              <p className="mt-1 text-sm text-secondary-text">
                Checks if anyone would rather have another room at these prices.
              </p>
              <p className="mt-2 text-sm">
                {view.swap.open
                  ? `Round ${view.swap.open.number} open: ${view.swap.open.answered} of ${view.swap.open.eligible} answered`
                  : `Last round closed: ${view.swap.closed?.answered} of ${view.swap.closed?.eligible} answered`}
              </p>
              {view.swap.closed?.everyoneAnsweredAndOwn && (
                <p className="mt-1 text-sm font-medium text-ledger">
                  No one prefers another place
                </p>
              )}
              <div className="mt-2">
                <Link
                  href={`/house/swap?month=${selected}`}
                  className="text-sm font-medium text-ledger underline"
                >
                  {view.swap.open ? "Manage the round" : "See the results"}
                </Link>
              </div>
            </section>
          )}

          {/* The manager also pays: the same "My total" and "My bills" the
              housemate sees, below the manager's house view. */}
          {view.mine && (
            <section className="rule-dotted mt-4 pt-6">
              <p className="text-sm text-secondary-text">My total for {monthLabel(selected)}</p>
              <p className="tnum mt-1 text-5xl font-semibold tracking-tight text-ink">
                {rm(view.mine.dueSen)}
              </p>
              <p className="mt-2 text-sm font-medium">
                {view.mine.status === "nothing" ? (
                  "Nothing due this month"
                ) : view.mine.status === "paid" ? (
                  <span className="text-ledger">Paid</span>
                ) : view.mine.status === "part" ? (
                  <span className="text-amber">{rm(view.mine.balanceSen)} left to pay</span>
                ) : (
                  <span className="text-amber">Not paid yet</span>
                )}
              </p>
              {view.mine.feeLines.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-sm">
                  {view.mine.feeLines.map((f, i) => (
                    <li key={i} className="flex justify-between">
                      <span className="text-secondary-text">{f.label}</span>
                      <span className="tnum">{rm(f.amountSen)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {view.mine && view.mine.shares.length > 0 && (
            <section className="rule-dotted mt-4 pt-6">
              <h2 className="text-lg font-semibold">My bills</h2>
              <ul className="mt-2">
                {view.mine.shares.map((s, i) => (
                  <BillLineWithWhy
                    key={i}
                    billLabel={s.billLabel}
                    amountSen={s.amountSen}
                    why={s.why}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        /* ---------- Housemate view ---------- */
        <>
          {/* My total for the month: the hero number, status below */}
          {view.mine && (
            <section className="rule-dotted mt-4 pt-6">
              <p className="text-sm text-secondary-text">My total for {monthLabel(selected)}</p>
              <p className="tnum mt-1 text-5xl font-semibold tracking-tight text-ink">
                {rm(view.mine.dueSen)}
              </p>
              <p className="mt-2 text-sm font-medium">
                {view.mine.status === "nothing" ? (
                  "Nothing due this month"
                ) : view.mine.status === "paid" ? (
                  <span className="text-ledger">Paid</span>
                ) : view.mine.status === "part" ? (
                  <span className="text-amber">{rm(view.mine.balanceSen)} left to pay</span>
                ) : (
                  <span className="text-amber">Not paid yet</span>
                )}
              </p>
              <p className="mt-1 text-sm text-secondary-text">
                {view.status === "open" ? "Open, may change" : "Closed"}
              </p>
              {view.mine.feeLines.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-sm">
                  {view.mine.feeLines.map((f, i) => (
                    <li key={i} className="flex justify-between">
                      <span className="text-secondary-text">{f.label}</span>
                      <span className="tnum">{rm(f.amountSen)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* My bill lines with "Why?" in place */}
          {view.mine && view.mine.shares.length > 0 && (
            <section className="rule-dotted mt-4 pt-6">
              <h2 className="text-lg font-semibold">My bills</h2>
              <ul className="mt-2">
                {view.mine.shares.map((s, i) => (
                  <BillLineWithWhy
                    key={i}
                    billLabel={s.billLabel}
                    amountSen={s.amountSen}
                    why={s.why}
                  />
                ))}
              </ul>
            </section>
          )}

          {/* My last 3 months */}
          {view.myHistory.length > 0 && (
            <section className="rule-dotted mt-4 pt-6">
              <h2 className="text-lg font-semibold">My last 3 months</h2>
              <ul className="mt-2 space-y-3">
                {view.myHistory.map((h) => (
                  <li key={h.month}>
                    <Link href={`/house/history/${h.month}`} className="block">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-medium">{monthLabel(h.month)}</span>
                        <span className="text-sm text-secondary-text">{h.label}</span>
                      </div>
                      <div className="mt-1 flex justify-between text-sm">
                        {h.dueSen !== null ? (
                          <>
                            <span className="text-secondary-text">Due</span>
                            <span className="tnum">{rm(h.dueSen)}</span>
                          </>
                        ) : (
                          <span className="text-secondary-text">Recorded month</span>
                        )}
                        {h.dueSen !== null && (
                          <span className="tnum ml-4 text-secondary-text">
                            paid {rm(h.paidSen ?? 0)}
                          </span>
                        )}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-2">
                <Link
                  href="/house/history"
                  className="text-sm font-medium text-ledger underline"
                >
                  All my months
                </Link>
              </div>
            </section>
          )}

          {/* Swap check: answer while a round is open */}
          {view.swap.open && (
            <section className="rule-dotted mt-4 pt-6">
              <h2 className="text-lg font-semibold">Swap check</h2>
              <p className="mt-2 text-sm font-medium text-amber">
                A round is open — give your answer
              </p>
              <p className="mt-1 text-sm text-secondary-text">
                {view.swap.open.answered} of {view.swap.open.eligible} answered.
                At these prices, which place would you choose?
              </p>
              <div className="mt-3">
                <Link
                  href={`/house/swap?month=${selected}`}
                  className="flex h-12 w-full items-center justify-center rounded-md bg-primary text-base font-medium text-primary-foreground active:bg-primary/90"
                >
                  Answer the swap check
                </Link>
              </div>
            </section>
          )}
        </>
      )}

      {/* Area links, both views; Settings manager-only */}
      <nav className="rule-dotted mt-8 space-y-3 border-t-0 pt-0">
        <NavLink href={`/house/bills?month=${selected}`}>Bills</NavLink>
        <NavLink href={`/house/report?month=${selected}`}>Report</NavLink>
        <NavLink href="/house/history">History</NavLink>
        <NavLink href={`/house/swap?month=${selected}`}>Swap check</NavLink>
        {session.isManager && <NavLink href="/house/settings">Settings</NavLink>}
      </nav>
    </main>
  );
}
