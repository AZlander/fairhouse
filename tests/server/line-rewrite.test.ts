// rewriteOpenLiveLines: old-format stored lines (no deduction fields,
// leftover note for everyone) are rewritten for OPEN live months only.
// Amounts never change; closed months are untouched; a second run is a
// no-op. Uses TEST_DATABASE_URL only; skips when unset.
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { getPrisma } from "../../src/server/db";
import { createBill, rewriteOpenLiveLines } from "../../src/server/bills";
import { createPlace, createPerson, setOccupancy, setAdjustment } from "../../src/server/setup";
import { closeMonth } from "../../src/server/months";
import type { Line } from "../../src/engine/types";

const TEST_URL = process.env.TEST_DATABASE_URL;
const dbAvailable = TEST_URL !== undefined;

const RM = (ringgit: number) => Math.round(ringgit * 100);

const getTestPrisma = () => {
  process.env.DATABASE_URL = TEST_URL;
  return getPrisma();
};

// Old engine output: base_split without the subtraction fields,
// rounding_note without extraSen.
const strip = (lines: Line[]): Line[] =>
  lines.map((l) =>
    l.kind === "base_split"
      ? { kind: l.kind, billSen: l.billSen, people: l.people, baseSen: l.baseSen }
      : l.kind === "rounding_note"
        ? { kind: l.kind, note: l.note }
        : l
  );

describe.skipIf(!dbAvailable)("rewriteOpenLiveLines", () => {
  let houseId: string;
  let sessionId: string;
  const people: Record<string, string> = {};

  async function sharesFor(month: string) {
    const prisma = getTestPrisma();
    return prisma.bill_share.findMany({
      where: { bill: { house_id: houseId, month } },
      orderBy: { person_id: "asc" },
      select: { bill_id: true, person_id: true, amount_sen: true, lines: true },
    });
  }

  beforeAll(async () => {
    const prisma = getTestPrisma();
    const house = await prisma.house.create({
      data: {
        name: "Line Rewrite Test House",
        link_hash: "lr-" + Math.random().toString(36).slice(2),
        recovery_hash: "lr-" + Math.random().toString(36).slice(2),
      },
    });
    houseId = house.id;

    const master = await createPlace(houseId, { label: "Master", hasAc: true });
    const regular = await createPlace(houseId, { label: "Regular", hasAc: false });

    for (const name of ["A", "B", "C"]) {
      people[name] = (await createPerson(houseId, { nickname: name })).id;
    }

    await setOccupancy(houseId, { personId: people.A, placeId: master.id, fromMonth: "2026-11" });
    await setOccupancy(houseId, { personId: people.B, placeId: master.id, fromMonth: "2026-11" });
    await setOccupancy(houseId, { personId: people.C, placeId: regular.id, fromMonth: "2026-11" });

    await setAdjustment(houseId, {
      placeId: master.id,
      amountSen: RM(20),
      fromMonth: "2026-01",
    });

    // Open month: adjusted rent, the bill whose lines get rewritten.
    await createBill(houseId, {
      month: "2026-12",
      type: "rent",
      label: "Rent",
      amountSen: RM(1000),
      method: "adjusted",
      memberIds: [people.A, people.B, people.C],
      config: {},
    });

    // Closed month: gap electricity, frozen by closeMonth.
    await createBill(houseId, {
      month: "2026-11",
      type: "electricity",
      label: "Electricity",
      amountSen: RM(150),
      method: "gap",
      memberIds: [people.A, people.B, people.C],
      config: { gapSen: RM(10) },
    });

    const session = await prisma.session.create({
      data: {
        house_id: houseId,
        token_hash: "lr-" + Math.random().toString(36).slice(2),
        is_manager: true,
        expires_at: new Date(Date.now() + 3600_000),
      },
    });
    sessionId = session.id;

    await closeMonth(houseId, sessionId, "2026-11");

    // Simulate old-format stored lines in both months, as the pre-change
    // engine would have written them.
    for (const month of ["2026-11", "2026-12"]) {
      for (const s of await sharesFor(month)) {
        await prisma.bill_share.update({
          where: { bill_id_person_id: { bill_id: s.bill_id, person_id: s.person_id } },
          data: { lines: strip(s.lines as unknown as Line[]) as unknown as object },
        });
      }
    }
  });

  afterAll(async () => {
    const prisma = getTestPrisma();
    await prisma.house.delete({ where: { id: houseId } });
  });

  it("rewrites open-month lines with the subtraction; amounts unchanged; closed month untouched", async () => {
    const prisma = getTestPrisma();

    await rewriteOpenLiveLines();

    // Open month (2026-12, adjusted): every share has the new base_split
    // with the subtraction fields; amounts still sum to the bill.
    // (100000 - 4000) / 3 = 32000 exact: A/B 34000, C 32000.
    const openShares = await sharesFor("2026-12");
    expect(openShares.length).toBe(3);
    for (const s of openShares) {
      const base = (s.lines as unknown as Line[]).find(
        (l) => l.kind === "base_split"
      );
      expect(base).toBeDefined();
      if (base?.kind !== "base_split") return;
      expect(base.noun).toBe("rent");
      expect(base.deductionSen).toBe(RM(40)); // 2 x RM20
      expect(base.deductionEachSen).toBeUndefined();
    }
    const amounts: Record<string, number> = {};
    for (const s of openShares) amounts[s.person_id] = s.amount_sen;
    expect(amounts[people.A]).toBe(RM(340));
    expect(amounts[people.B]).toBe(RM(340));
    expect(amounts[people.C]).toBe(RM(320));
    expect(openShares.reduce((sum, s) => sum + s.amount_sen, 0)).toBe(RM(1000));

    // Closed month (2026-11): lines still in old format, untouched.
    const closedShares = await sharesFor("2026-11");
    expect(closedShares.length).toBe(3);
    for (const s of closedShares) {
      const base = (s.lines as unknown as Line[]).find(
        (l) => l.kind === "base_split"
      );
      if (base?.kind !== "base_split") throw new Error("expected base_split");
      expect(base.deductionSen).toBeUndefined();
      expect(base.noun).toBeUndefined();
    }
    // Amounts unchanged and still total the bill.
    expect(closedShares.reduce((sum, s) => sum + s.amount_sen, 0)).toBe(RM(150));

    void prisma;
  });

  it("a second run changes nothing (idempotent)", async () => {
    const before = await sharesFor("2026-12");
    await rewriteOpenLiveLines();
    const after = await sharesFor("2026-12");
    expect(after).toEqual(before);
  });

  it("a row whose stored amount disagrees with the re-split keeps its old lines", async () => {
    const prisma = getTestPrisma();
    // Tamper with one amount so the re-split disagrees: the rewrite must
    // leave that row's lines (and amount) alone.
    const rows = await sharesFor("2026-12");
    const victim = rows[0];
    await prisma.bill_share.update({
      where: { bill_id_person_id: { bill_id: victim.bill_id, person_id: victim.person_id } },
      data: { amount_sen: victim.amount_sen + 1 },
    });

    await rewriteOpenLiveLines();

    const rowsAfter = await sharesFor("2026-12");
    const tampered = rowsAfter.find(
      (r) => r.person_id === victim.person_id
    );
    expect(tampered?.amount_sen).toBe(victim.amount_sen + 1);
    // The re-split no longer matches, so lines were left as they were
    // (still the new format from the first rewrite, unchanged).
    expect(tampered?.lines).toEqual(victim.lines);
  });
});
