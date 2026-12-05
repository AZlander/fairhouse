"use client";

// Shared month picker: a native select showing "December 2026" with
// previous/next arrows. Sends YYYY-MM like <input type="month"> did, but
// renders the same dropdown on Safari and Firefox too.
import { useState } from "react";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// "2026-12" -> "December 2026"; leaves odd values alone.
function label(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  return `${MONTH_NAMES[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}

function shift(month: string, months: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  const d = new Date(Number(m[1]), Number(m[2]) - 1 + months, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function MonthSelect({
  id,
  name,
  value: controlled,
  defaultValue,
  onValueChange,
  disabled,
  className,
  ...rest
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (month: string) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [inner, setInner] = useState(defaultValue ?? "");
  const month = controlled ?? (inner || currentMonth());

  function select(next: string) {
    if (controlled === undefined) setInner(next);
    onValueChange?.(next);
  }

  return (
    <div
      className={`flex h-12 items-center rounded-md border border-hairline bg-card ${className ?? ""}`}
    >
      <button
        type="button"
        aria-label="Previous month"
        disabled={disabled}
        onClick={() => select(shift(month, -1))}
        className="h-full shrink-0 px-3 text-lg leading-none active:bg-muted"
      >
        ‹
      </button>
      <select
        id={id}
        name={name}
        aria-label={rest["aria-label"]}
        value={month}
        disabled={disabled}
        onChange={(e) => select(e.target.value)}
        className="h-full min-w-0 flex-1 cursor-pointer appearance-none bg-transparent px-1 text-center text-base"
      >
        {/* The picker is free-ranging; the current month anchors the list,
            and the current value is always an option, even when the arrows
            have moved it outside the 12-months-either-side window. */}
        {[
          ...new Set([
            ...Array.from({ length: 25 }, (_, i) => shift(currentMonth(), i - 12)),
            month,
          ]),
        ]
          .sort((a, b) => a.localeCompare(b))
          .map((m) => (
            <option key={m} value={m}>
              {label(m)}
            </option>
          ))}
      </select>
      <button
        type="button"
        aria-label="Next month"
        disabled={disabled}
        onClick={() => select(shift(month, 1))}
        className="h-full shrink-0 px-3 text-lg leading-none active:bg-muted"
      >
        ›
      </button>
    </div>
  );
}
