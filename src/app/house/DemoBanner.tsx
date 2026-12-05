"use client";

// Demo house banner: every demo screen shows it. Includes the view-as
// switch (demo only; the server enforces is_demo and drops manager
// rights while viewing as someone).
import { useState } from "react";

export default function DemoBanner({
  people,
  currentPersonId,
  isManager,
  managerPersonId,
  viewingAs,
}: {
  people: Array<{ id: string; nickname: string }>;
  currentPersonId: string | null;
  isManager: boolean;
  managerPersonId: string | null;
  viewingAs: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function viewAs(personId: string | null) {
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
      // A refresh reruns the server components but keeps client state, so
      // pages that fetched data once (Bills, Report, Swap) would still show
      // the previous view. Reload to remount everything.
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  async function leaveDemo() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/demo/leave", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? "Could not leave the demo");
        return;
      }
      window.location.href = "/";
    } finally {
      setBusy(false);
    }
  }

  const managerNickname =
    people.find((p) => p.id === managerPersonId)?.nickname ?? "";
  // The switch shows only while viewing as the manager; "Back to manager"
  // appears while viewing as someone else.
  const viewingSomeone = viewingAs !== null && currentPersonId !== managerPersonId;

  return (
    <div className="bg-accent py-3">
      <div className="mx-auto w-full max-w-md px-6">
      <p className="text-sm font-medium text-accent-foreground">
        Demo house: all people and amounts are invented.{" "}
        <button
          type="button"
          className="underline disabled:opacity-50"
          disabled={busy}
          onClick={leaveDemo}
        >
          Leave demo
        </button>
      </p>
      {isManager && !viewingSomeone && (
        <div className="mt-2">
          <label htmlFor="view-as" className="text-sm text-accent-foreground">
            View as
          </label>
          <select
            id="view-as"
            value=""
            disabled={busy}
            onChange={(e) => viewAs(e.target.value)}
            className="ml-2 h-10 rounded-md border border-hairline bg-card px-2 text-sm"
          >
            <option value="">Pick a person</option>
            {people
              .filter((p) => p.id !== managerPersonId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nickname}
                </option>
              ))}
          </select>
        </div>
      )}
      {viewingSomeone && (
        <button
          type="button"
          className="mt-2 text-sm font-medium text-ledger underline"
          disabled={busy}
          onClick={() => viewAs(null)}
        >
          Back to manager{managerNickname ? ` (${managerNickname})` : ""}
        </button>
      )}
      {error && <p className="mt-1 text-sm text-error">{error}</p>}
      </div>
    </div>
  );
}
