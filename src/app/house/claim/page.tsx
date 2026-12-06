"use client";

// Claim page (section 3): pick your name; the link warning is shown plainly.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type Person = {
  id: string;
  nickname: string;
  active: boolean;
  claimed: boolean;
  mine: boolean;
};

export default function ClaimPage() {
  const router = useRouter();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alreadyClaimed, setAlreadyClaimed] = useState(false);

  async function load() {
    const res = await fetch("/api/house/people");
    if (res.status === 401) {
      router.push("/");
      return;
    }
    const data = await res.json();
    setPeople(data.people);
    if (data.people.some((p: Person) => p.mine)) {
      setAlreadyClaimed(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function claim(personId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not pick that name");
        load();
        return;
      }
      router.push("/house");
    } catch {
      setError("Could not pick that name");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-24 pt-4">
      <h1 className="text-2xl font-semibold tracking-tight">Pick your name</h1>

      <p className="mt-4 rounded-md bg-accent p-4 text-sm leading-relaxed text-accent-foreground">
        Anyone with this house link can join and see the bills. Only share it
        with people in the house.
      </p>

      <div className="rule-dotted mt-6 pt-4">
        {people === null ? (
          <p className="text-secondary-text">Loading...</p>
        ) : alreadyClaimed ? (
          <p className="text-secondary-text">You already picked your name.</p>
        ) : (
          <ul className="space-y-2">
            {people.map((p) => (
              <li key={p.id}>
                <Button
                  variant={p.claimed ? "ghost" : "outline"}
                  size="lg"
                  disabled={busy || p.claimed || !p.active}
                  onClick={() => claim(p.id)}
                  className="h-12 w-full justify-start text-base"
                >
                  {p.nickname}
                  {p.claimed && <span className="ml-auto text-sm text-secondary-text">taken</span>}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-error">
          {error}
        </p>
      )}

      <div className="mt-auto pt-8 md:mt-12">
        <Button variant="link" onClick={() => router.push("/house")} className="text-base">
          Back to my house
        </Button>
      </div>
    </main>
  );
}
