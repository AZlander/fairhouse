"use client";

// Shared status pill: the same small rounded pill everywhere a paid,
// unpaid or overpaid status appears. Green for paid, amber for unpaid,
// neutral for overpaid.
const TONES = {
  paid: "bg-ledger/10 text-ledger",
  unpaid: "bg-amber/15 text-amber",
  over: "bg-secondary text-foreground",
} as const;

export default function StatusPill({
  tone,
  children,
}: {
  tone: keyof typeof TONES;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-sm font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
