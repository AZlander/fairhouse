"use client";

// Demo house banner: every demo screen shows it. Includes the view-as
// switch (demo only; the server enforces is_demo).
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function DemoBanner({
  people,
  currentPersonId,
  isManager,
  managerPersonId,
}: {
  people: Array<{ id: string; nickname: string }>;
  currentPersonId: string | null;
  isManager: boolean;
  managerPersonId: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function viewAs(personId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/demo/view-as", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not switch view");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-accent px-6 py-3">
      <p className="text-sm font-medium text-accent-foreground">
        Demo house: all people and amounts are invented.
      </p>
      {isManager && (
        <div className="mt-2">
          <label htmlFor="view-as" className="text-sm text-accent-foreground">
            View as
          </label>
          <select
            id="view-as"
            value={currentPersonId ?? ""}
            disabled={busy}
            onChange={(e) => viewAs(e.target.value)}
            className="ml-2 h-10 rounded-md border border-hairline bg-card px-2 text-sm"
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nickname}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="ml-2 text-sm font-medium text-ledger underline"
            disabled={busy || currentPersonId === managerPersonId}
            onClick={() => managerPersonId && viewAs(managerPersonId)}
          >
            Back to manager
            {managerPersonId
              ? ` (${people.find((p) => p.id === managerPersonId)?.nickname ?? ""})`
              : ""}
          </button>
        </div>
      )}
      {error && <p className="mt-1 text-sm text-error">{error}</p>}
    </div>
  );
}
