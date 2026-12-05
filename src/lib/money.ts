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
