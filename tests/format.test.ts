// Formatter tests: place labels on rent adjustments, percentage
// formatting with up to 2 decimals and no trailing zeros, and the
// "show the arithmetic" sentences for base splits, AC gaps and leftover
// sen, including older stored lines without the new fields.
import { describe, expect, it } from "vitest";
import { formatLine, formatLines } from "../src/engine/format";
import { splitBill } from "../src/engine/split";
import { places, persons, members, rentBill, electricityGap, equalBill } from "./fixtures";

const RM = (ringgit: number) => Math.round(ringgit * 100);

// Parse the last RM figure in a sentence; used for the "adds up" checks.
const lastRm = (s: string): number => {
  const m = s.match(/(RM)(\d[\d,]*\.\d{2})(?!.*RM)/);
  if (!m) throw new Error(`no RM figure in: ${s}`);
  return Math.round(parseFloat(m[2].replace(/,/g, "")) * 100);
};

// The written arithmetic must add up: every RM figure on a line, plus the
// person's own +/- amounts, must combine to the share (or be checked
// per-kind by the caller). Here: figures in the sentence, as sen; the
// sign before RM ("+RM20.00", "-RM10.00") is kept.
const rmFigures = (s: string): number[] => {
  const out: number[] = [];
  const re = /([-+]?)(RM)(\d[\d,]*(?:\.\d{2})?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const sign = m[1] === "-" ? -1 : 1;
    out.push(sign * Math.round(parseFloat(m[3].replace(/,/g, "")) * 100));
  }
  return out;
};

describe("rent adjustment lines", () => {
  it("shows the place's label, not its ID, when labels are passed", () => {
    const line = formatLine(
      { kind: "rent_adjustment", placeId: "master", adjustmentSen: RM(20) },
      { master: "Master bedroom", single: "Single room" }
    );
    expect(line).toBe("Master bedroom: +RM20.00");
  });

  it("falls back to the place ID when no label is given", () => {
    const line = formatLine({
      kind: "rent_adjustment",
      placeId: "single",
      adjustmentSen: RM(-10),
    });
    expect(line).toBe("single: -RM10.00");
  });

  it("formatLines passes labels through to every line", () => {
    const lines = formatLines(
      [
        { kind: "rent_adjustment", placeId: "master", adjustmentSen: RM(20) },
        { kind: "rent_adjustment", placeId: "master", adjustmentSen: RM(20) },
      ],
      { master: "Master bedroom" }
    );
    expect(lines[0]).toBe("Master bedroom: +RM20.00");
    expect(lines[1]).toBe(lines[0]);
  });
});

describe("percentage formatting", () => {
  it("shows whole percentages without decimals (4000 bp -> 40%)", () => {
    const line = formatLine({
      kind: "shared_pool",
      bp: 4000,
      poolSen: RM(60),
      people: 5,
      shareSen: RM(12),
    });
    expect(line).toBe("Shared 40%: RM60.00 between 5 people: RM12.00");
  });

  it("shows one decimal without trailing zero (1250 bp -> 12.5%)", () => {
    const line = formatLine({
      kind: "percent_share",
      bp: 1250,
      billSen: RM(100),
      shareSen: RM(12.5),
    });
    expect(line).toBe("12.5% of RM100.00: RM12.50");
  });

  it("shows two decimals without rounding to a whole (3333 bp -> 33.33%)", () => {
    const line = formatLine({
      kind: "percent_share",
      bp: 3333,
      billSen: RM(100),
      shareSen: RM(33.33),
    });
    expect(line).toBe("33.33% of RM100.00: RM33.33");
  });
});

describe("gap base split shows the subtraction", () => {
  // T4-shaped bill: RM150.00, gap RM10, 2 AC people of 5.
  it("writes RM150 bill minus RM20 the 2 AC people pay extra = RM130 split by 3 = RM43.33", () => {
    const line = formatLine({
      kind: "base_split",
      billSen: RM(150),
      people: 3,
      baseSen: RM(43.33),
      noun: "bill",
      deductionSen: RM(20),
      deductionPeople: 2,
      deductionEachSen: RM(10),
    });
    expect(line).toBe(
      "RM150.00 bill, minus RM20.00 that the 2 AC people pay extra (RM10.00 each) = RM130.00, split by 3 = RM43.33 each"
    );
  });

  it("one AC person reads 'the 1 AC person pays extra', not 'people'", () => {
    const line = formatLine({
      kind: "base_split",
      billSen: RM(150),
      people: 3,
      baseSen: RM(46.66),
      noun: "bill",
      deductionSen: RM(10),
      deductionPeople: 1,
      deductionEachSen: RM(10),
    });
    expect(line).toBe(
      "RM150.00 bill, minus RM10.00 that the 1 AC person pays extra (RM10.00 each) = RM140.00, split by 3 = RM46.66 each"
    );
  });

  it("AC people get '+RM10.00 because your room has AC'", () => {
    expect(formatLine({ kind: "ac_gap", gapSen: RM(10) })).toBe(
      "+RM10.00 because your room has AC"
    );
  });

  it("the written arithmetic adds up to the share (non-AC, 2 AC + 1 non-AC)", () => {
    // The user's example: RM150, gap RM10, 2 AC of 3 people.
    const three = [members[0], members[1], members[4]]; // A, B master; E single
    const result = splitBill({
      bill: electricityGap(RM(150), RM(10)),
      rounding: "exact",
      members: three,
      places,
      people: persons,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cShare = result.shares.find((s) => s.personId === "E");
    expect(cShare).toBeDefined();
    const text = formatLines(cShare!.lines);
    expect(text[0]).toBe(
      "RM150.00 bill, minus RM20.00 that the 2 AC people pay extra (RM10.00 each) = RM130.00, split by 3 = RM43.33 each"
    );
    // Non-AC share: all three remainders are x/3, so the leftover sen tie
    // goes to the lowest sort (A). E gets exactly the floored base, with
    // no leftover line.
    const f = rmFigures(text[0]);
    expect(f[0] - f[1]).toBe(RM(130));
    expect(cShare!.amountSen).toBe(RM(43.33));
    expect(
      cShare!.lines.some((l) => l.kind === "rounding_note")
    ).toBe(false);
  });

  it("the written arithmetic adds up to the share (AC person, 2 AC + 1 non-AC)", () => {
    const three = [members[0], members[1], members[4]];
    const result = splitBill({
      bill: electricityGap(RM(150), RM(10)),
      rounding: "exact",
      members: three,
      places,
      people: persons,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const aShare = result.shares.find((s) => s.personId === "A");
    const text = formatLines(aShare!.lines);
    expect(text[1]).toBe("+RM10.00 because your room has AC");
    expect(text[2]).toBe("+RM0.01 so everyone's shares add up to exactly the bill");
    // AC share: floor(4333.33) + 1000 gap + 1 leftover = 5334.
    expect(aShare!.amountSen).toBe(RM(53.34));
    // base + AC gap + leftover = share.
    const base = lastRm(text[0]);
    expect(base + RM(10) + 1).toBe(aShare!.amountSen);
  });
});

describe("adjusted base split shows the subtraction", () => {
  // T1-shaped bill: RM1,000.00 rent, Master +20, Single -10, 5 people.
  it("writes RM1,000 rent minus RM30 of room differences = RM970 split by 5 = RM194.00", () => {
    const line = formatLine({
      kind: "base_split",
      billSen: RM(1000),
      people: 5,
      baseSen: RM(194),
      noun: "rent",
      deductionSen: RM(30),
    });
    expect(line).toBe(
      "RM1,000.00 rent, minus RM30.00 of room differences = RM970.00, split by 5 = RM194.00 each"
    );
  });

  it("the person's own room line reads 'Master: +RM20.00'", () => {
    const line = formatLine(
      { kind: "rent_adjustment", placeId: "master", adjustmentSen: RM(20) },
      { master: "Master" }
    );
    expect(line).toBe("Master: +RM20.00");
  });

  it("the written arithmetic adds up to the share for Master and Single", () => {
    const result = splitBill({
      bill: rentBill(RM(1000), { master: RM(20), single: RM(-10) }),
      rounding: "exact",
      members,
      places,
      people: persons,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    for (const [personId, adjSen, expectedShare] of [
      ["A", RM(20), RM(214)],
      ["E", RM(-10), RM(184)],
    ] as const) {
      const share = result.shares.find((s) => s.personId === personId);
      const text = formatLines(share!.lines, { master: "Master", single: "Single" });
      const base = lastRm(text[0]);
      expect(base).toBe(RM(194)); // 970 / 5
      const own = rmFigures(text[1]);
      expect(own[0]).toBe(adjSen);
      // base + own adjustment = share (whole sen here; no leftover).
      expect(base + adjSen).toBe(expectedShare);
      expect(share!.amountSen).toBe(expectedShare);
    }
  });

  it("a negative room-difference total reads 'plus'", () => {
    const line = formatLine({
      kind: "base_split",
      billSen: RM(1000),
      people: 5,
      baseSen: RM(206),
      noun: "rent",
      deductionSen: -RM(30),
    });
    expect(line).toBe(
      "RM1,000.00 rent, plus RM30.00 of room differences = RM1,030.00, split by 5 = RM206.00 each"
    );
  });
});

describe("leftover sen line", () => {
  it("only the receiver sees '+RM0.01 so everyone's shares add up to exactly the bill'", () => {
    const line = formatLine({
      kind: "rounding_note",
      note: "leftover_sen",
      extraSen: 1,
    });
    expect(line).toBe("+RM0.01 so everyone's shares add up to exactly the bill");
  });

  it("T5: exactly one person (A, largest remainder) has a leftover line; others have none", () => {
    const result = splitBill({
      bill: equalBill(RM(63.01)),
      rounding: "exact",
      members,
      places,
      people: persons,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const leftovers = result.shares.filter((s) =>
      s.lines.some((l) => l.kind === "rounding_note" && l.note === "leftover_sen")
    );
    expect(leftovers.map((s) => s.personId)).toEqual(["A"]);
    const aNote = result.shares
      .find((s) => s.personId === "A")!
      .lines.find((l) => l.kind === "rounding_note");
    expect(aNote).toEqual({ kind: "rounding_note", note: "leftover_sen", extraSen: 1 });
    // B-E: no rounding_note at all.
    for (const id of ["B", "C", "D", "E"]) {
      const notes = result.shares
        .find((s) => s.personId === id)!
        .lines.filter((l) => l.kind === "rounding_note");
      expect(notes).toEqual([]);
    }
  });

  it("the leftover line's amount plus the floor makes the share (T5)", () => {
    const result = splitBill({
      bill: equalBill(RM(63.01)),
      rounding: "exact",
      members,
      places,
      people: persons,
    });
    if (!result.ok) return;
    const aShare = result.shares.find((s) => s.personId === "A")!;
    const note = aShare.lines.find(
      (l) => l.kind === "rounding_note" && l.note === "leftover_sen"
    ) as { extraSen?: number } | undefined;
    expect(note?.extraSen).toBe(1);
    // 12.60 floor + 0.01 = 12.61 share.
    expect(aShare.amountSen - (note?.extraSen ?? 0)).toBe(RM(12.60));
  });

  it("up5 keeps its note for everyone", () => {
    const result = splitBill({
      bill: equalBill(RM(63.01)),
      rounding: "up5",
      members,
      places,
      people: persons,
    });
    if (!result.ok) return;
    for (const s of result.shares) {
      expect(
        s.lines.some(
          (l) => l.kind === "rounding_note" && l.note === "rounded_up_5"
        )
      ).toBe(true);
    }
  });
});

describe("older stored lines without the new fields still format", () => {
  it("base_split without deduction fields keeps the old wording", () => {
    const line = formatLine({
      kind: "base_split",
      billSen: RM(150),
      people: 3,
      baseSen: RM(43.33),
    });
    expect(line).toBe("Base RM150.00 split by 3 people: RM43.33");
  });

  it("leftover_sen note without extraSen keeps the old wording", () => {
    const line = formatLine({ kind: "rounding_note", note: "leftover_sen" });
    expect(line).toBe("Leftover sen go to the largest remainders");
  });

  it("splitting a bill and formatting its lines end to end", () => {
    const result = splitBill({
      bill: rentBill(RM(1000), { master: RM(20), single: RM(-10) }),
      rounding: "exact",
      members,
      places,
      people: persons,
    });
    if (!result.ok) return;
    for (const s of result.shares) {
      for (const t of formatLines(s.lines)) {
        expect(typeof t).toBe("string");
        expect(t.length).toBeGreaterThan(0);
      }
    }
  });
});
