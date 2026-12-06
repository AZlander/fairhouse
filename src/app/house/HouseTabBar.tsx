"use client";

// Fixed bottom tab bar for every /house page: Home, Bills, Report, Swap,
// History. Active tab in ledger green. 56px tall with safe-area padding;
// pages add their own bottom padding so content is never covered.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon, ReceiptTextIcon, PieChartIcon, ArrowLeftRightIcon, ClockIcon } from "lucide-react";

const TABS = [
  { href: "/house", label: "Home", icon: HomeIcon },
  { href: "/house/bills", label: "Bills", icon: ReceiptTextIcon },
  { href: "/house/report", label: "Report", icon: PieChartIcon },
  { href: "/house/swap", label: "Swap", icon: ArrowLeftRightIcon },
  { href: "/house/history", label: "History", icon: ClockIcon },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === "/house") return pathname === "/house";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function HouseTabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline bg-card pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex h-14 w-full max-w-md items-stretch">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  active ? "text-ledger" : "text-secondary-text"
                }`}
              >
                <Icon aria-hidden size={20} strokeWidth={active ? 2.2 : 1.8} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
