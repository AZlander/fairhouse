// Shared money formatter for screens: "RM1,300.00" — comma thousands,
// always two decimals (same output as src/engine/format.ts). Negative
// amounts keep their minus sign in front: "-RM10.00".
export function rm(sen: number): string {
  const sign = sen < 0 ? "-" : "";
  return `${sign}RM${(Math.abs(sen) / 100).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

// Money input -> sen; null when empty or invalid. parseRM takes no sign
// (bills and fees are always positive); parseSignedRM also accepts an
// optional leading minus — plain "-" or the Unicode "−" some phone
// keyboards type — and is used only for room differences, which may be
// negative.
const RM_UNSIGNED = /^\d+(\.\d{1,2})?$/;
const RM_SIGNED = /^[-−]?\d+(\.\d{1,2})?$/;

export function parseRM(text: string): number | null {
  const t = text.trim();
  if (!RM_UNSIGNED.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

export function parseSignedRM(text: string): number | null {
  const t = text.trim();
  if (!RM_SIGNED.test(t)) return null;
  const negative = t.startsWith("-") || t.startsWith("−");
  const sen = Math.round(parseFloat(negative ? t.slice(1) : t) * 100);
  return negative ? -sen : sen;
}
