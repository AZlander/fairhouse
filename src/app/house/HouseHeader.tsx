"use client";

// Shared header for every /house page: house name on the left (with an
// optional small line under it, e.g. "You are Aina (manager)"), and for
// the manager a Settings gear button on the right. The bottom tab bar
// replaces the old "← Home" link. No gear on Settings itself.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SettingsIcon } from "lucide-react";

export default function HouseHeader({
  houseName,
  subline,
  isManager,
}: {
  houseName: string;
  subline?: string;
  isManager: boolean;
}) {
  const pathname = usePathname();
  const showGear = isManager && pathname !== "/house/settings";
  return (
    <header className="sticky top-0 z-10 border-b border-hairline bg-card">
      <div className="mx-auto flex min-h-14 w-full max-w-md items-center justify-between gap-3 px-6 py-2">
        <div className="min-w-0">
          <span className="block truncate text-base font-semibold">{houseName}</span>
          {subline && (
            <span className="block truncate text-xs text-secondary-text">{subline}</span>
          )}
        </div>
        {showGear && (
          <Link
            href="/house/settings"
            aria-label="Settings"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-ink active:bg-muted"
          >
            <SettingsIcon aria-hidden size={20} />
          </Link>
        )}
      </div>
    </header>
  );
}
