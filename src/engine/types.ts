// Public types for the fairness engine. Pure data; no imports from
// src/server, src/app, Prisma, React, Next.js or the clock.

export type Rounding = "exact" | "up5";

export type BillType =
  | "rent"
  | "electricity"
  | "water"
  | "wifi"
  | "groceries"
  | "other";

export type Person = { id: string; sort: number };

export type Place = { id: string; hasAc: boolean; sort: number };

// One place per person per month; placeId is required.
export type Member = { personId: string; placeId: string };

export type EqualConfig = Record<string, never>;

// Rent adjustments are per place (rent_adjustment table); a member's
// adjustment comes from their place. One source only.
export type AdjustedConfig = {
  adjustments: Record<string, number>; // placeId -> signed sen per person
};

export type PoolsConfig = {
  sharedBp: number; // 10000 = 100%
  acBp: number;
  nonacBp: number;
};

export type GapConfig = { gapSen: number };

export type PercentConfig = {
  percents: Record<string, number>; // personId -> bp, must total 10000
};

export type CustomConfig = {
  amounts: Record<string, number>; // personId -> sen, must total the bill
};

export type RecordConfig = Record<string, never>;

export type BillMethod =
  | "equal"
  | "adjusted"
  | "pools"
  | "gap"
  | "percent"
  | "custom"
  | "record";

export type Bill = {
  amountSen: number; // positive whole sen
  type: BillType;
  method: BillMethod;
  config: EqualConfig | AdjustedConfig | PoolsConfig | GapConfig | PercentConfig | CustomConfig | RecordConfig;
  members: Member[];
};

// "Why do I pay this?" lines are structured data, not English strings,
// so a BM formatter can be added later.
export type Line =
  | { kind: "equal_split"; billSen: number; people: number; shareSen: number }
  | {
      kind: "shared_pool";
      bp: number;
      poolSen: number;
      people: number;
      shareSen: number;
    }
  | {
      kind: "ac_pool";
      bp: number;
      poolSen: number;
      people: number;
      shareSen: number;
    }
  | {
      kind: "nonac_pool";
      bp: number;
      poolSen: number;
      people: number;
      shareSen: number;
    }
  | {
      kind: "base_split";
      billSen: number;
      people: number;
      baseSen: number;
      // Newer lines carry the subtraction the base came from, so the
      // sentence can show it. Older stored lines have none of these and
      // still format (without the subtraction clause).
      noun?: "rent" | "bill"; // what the bill is called in the sentence
      deductionSen?: number; // subtracted from the bill before the split
      deductionPeople?: number; // gap only: how many pay the deduction
      deductionEachSen?: number; // gap only: the per-person deduction
    }
  | { kind: "rent_adjustment"; placeId: string; adjustmentSen: number }
  | { kind: "ac_gap"; gapSen: number }
  | { kind: "percent_share"; bp: number; billSen: number; shareSen: number }
  | { kind: "custom_amount"; amountSen: number }
  | {
      kind: "rounding_note";
      note: "leftover_sen" | "rounded_up_5";
      // leftover_sen only: the extra sen this person received. Only
      // receivers get the line; nobody else sees a leftover line.
      extraSen?: number;
    };

export type Share = {
  personId: string;
  amountSen: number;
  lines: Line[];
};

export type EngineError = {
  code:
    | "NO_MEMBERS"
    | "AMOUNT_INVALID"
    | "PERCENT_TOTAL"
    | "CUSTOM_TOTAL"
    | "NEGATIVE_SHARE"
    | "EMPTY_AC_POOL"
    | "EMPTY_NONAC_POOL"
    | "GAP_NEEDS_BOTH"
    | "UNKNOWN_PLACE"
    | "MISSING_PERCENT"
    | "MISSING_AMOUNT";
  message: string;
};

export type SplitResult =
  | {
      ok: true;
      shares: Share[];
      surplusSen?: number; // up5 only: collected minus bill
      acGapSen?: number; // pools only: AC share minus non-AC share, in sen
    }
  | { ok: false; error: EngineError };

// Report inputs: fees and payments already filtered to the month by the
// service layer.
export type Fee = { personId: string; label: string; amountSen: number };
export type Payment = { personId: string; amountSen: number };

export type ReportInput = {
  bills: Bill[];
  fees: Fee[];
  payments: Payment[];
  rounding: Rounding;
};

export type PersonReport = {
  personId: string;
  dueSen: number; // shares + fees
  paidSen: number;
  balanceSen: number; // due - paid
  feeLines: Array<{ label: string; amountSen: number }>;
};

export type HouseReport = {
  billsTotalSen: number;
  sharesTotalSen: number;
  feesTotalSen: number;
  surplusSen: number;
  collectedSen: number;
};

export type Report =
  | {
      ok: true;
      people: PersonReport[];
      house: HouseReport;
    }
  | { ok: false; error: EngineError };

export type SwapInput = {
  bills: Bill[];
  members: Member[];
  places: Place[];
  people: Person[];
  rounding: Rounding;
};

export type SwapPrices =
  | {
      ok: true;
      places: Array<{ placeId: string; priceSen: number }>;
    }
  | { ok: false; error: EngineError };
