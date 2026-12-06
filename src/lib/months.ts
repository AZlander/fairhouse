// Month label helper: "2026-12" -> "December 2026". Screens show month
// names; only the wire and the DB use YYYY-MM.

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// The house lives in Malaysia: "now" means Kuala Lumpur, so the month
// rolls over at midnight MYT, not the viewer's device time.
export function currentMonthKL(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
  return parts; // en-CA gives YYYY-MM directly
}

export function monthLabel(month: string): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return month;
  return `${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}`;
}
