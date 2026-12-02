// Fairness engine public API. Pure functions only: no imports from
// src/server, src/app, Prisma, React, Next.js or the clock.
export { splitBill } from "./split";
export type { SplitInput } from "./split";
export { buildReport } from "./report";
export type { ReportContext } from "./report";
export { computeSwapPrices } from "./swap";
export { formatLine, formatLines } from "./format";
export { validateBill } from "./validate";
export type { Validation } from "./validate";
export { frac, add, sub, mul, floor, toNumber } from "./fraction";
export type { Frac } from "./fraction";
export { roundExact, roundUp5 } from "./rounding";
export * from "./types";
