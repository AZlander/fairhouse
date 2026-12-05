"use client";

// Shared header for every house screen except /house itself: house name
// and a link home. Hidden on /house, which has its own title.
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function HouseHeader({ houseName }: { houseName: string }) {
  const pathname = usePathname();
  if (pathname === "/house") return null;

  return (
    <header className="sticky top-0 z-10 border-b border-hairline bg-card">
      <div className="mx-auto flex h-14 w-full max-w-md items-center justify-between gap-3 px-6">
        <span className="truncate text-base font-semibold">{houseName}</span>
        <Link
          href="/house"
          className="shrink-0 text-sm font-medium text-ledger underline"
        >
          ← Home
        </Link>
      </div>
    </header>
  );
}
