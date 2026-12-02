// Exact rational arithmetic over BigInt. Money never goes through floats.
export type Frac = { num: bigint; den: bigint }; // den > 0

export function frac(num: bigint | number, den: bigint | number = 1n): Frac {
  const n = typeof num === "bigint" ? num : BigInt(num);
  const d = typeof den === "bigint" ? den : BigInt(den);
  if (d <= 0n) throw new Error("denominator must be positive");
  return { num: n, den: d };
}

export function add(a: Frac, b: Frac): Frac {
  return { num: a.num * b.den + b.num * a.den, den: a.den * b.den };
}

export function sub(a: Frac, b: Frac): Frac {
  return { num: a.num * b.den - b.num * a.den, den: a.den * b.den };
}

export function mul(a: Frac, b: Frac): Frac {
  return { num: a.num * b.num, den: a.den * b.den };
}

export function floor(a: Frac): bigint {
  // Euclidean-style floor that is correct for negative values too.
  const q = a.num / a.den;
  const r = a.num % a.den;
  if (r < 0n) return q - 1n;
  return q;
}

export function toNumber(a: Frac): number {
  return Number(a.num) / Number(a.den);
}
