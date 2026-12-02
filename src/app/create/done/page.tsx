"use client";

// After creating a house: the manager adds their own name first (bound to
// this session), then the link and recovery code are shown exactly once.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type NewHouse = { link: string; recoveryCode: string };

export default function CreateDonePage() {
  const router = useRouter();
  const [data, setData] = useState<NewHouse | null>(null);
  const [origin, setOrigin] = useState("");
  const [nickname, setNickname] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [named, setNamed] = useState(false);

  useEffect(() => {
    const raw = sessionStorage.getItem("fh_new_house");
    if (raw) {
      setData(JSON.parse(raw));
      sessionStorage.removeItem("fh_new_house");
    }
    setOrigin(window.location.origin);
  }, []);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (!nickname.trim()) return;
    setBusy(true);
    setError(null);
    try {
      // Create the person record, then claim it for this session.
      const personRes = await fetch("/api/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: nickname.trim() }),
      });
      const person = await personRes.json();
      if (!personRes.ok) {
        setError(person.message ?? "Could not save that name");
        return;
      }
      const claimRes = await fetch("/api/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId: person.id }),
      });
      if (!claimRes.ok) {
        const claimErr = await claimRes.json();
        setError(claimErr.message ?? "Could not save that name");
        return;
      }
      setNamed(true);
    } catch {
      setError("Could not save that name");
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-start justify-center px-6">
        <h1 className="text-2xl font-semibold">Nothing to show</h1>
        <p className="mt-3 text-secondary-text">
          This page shows the house link only right after creating the house.
        </p>
        <Link href="/" className={`${buttonVariants({ variant: "link" })} mt-6`}>
          Back to start
        </Link>
      </main>
    );
  }

  // Step 1: the manager names themselves before anything else.
  if (!named) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Your house is ready</h1>
        <p className="mt-3 text-secondary-text">
          First, add your own name. You are the bill manager.
        </p>
        <form onSubmit={saveName} className="mt-8 space-y-6">
          <Field>
            <FieldLabel htmlFor="my-name">Your name</FieldLabel>
            <Input
              id="my-name"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="A nickname"
              required
              maxLength={30}
              autoFocus
            />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-error">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy}>
            {busy ? "Saving..." : "Save my name"}
          </Button>
        </form>
      </main>
    );
  }

  // Step 2: link and recovery code, shown exactly once.
  const fullLink = `${origin}${data.link}`;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col px-6 pb-12 pt-16 md:min-h-dvh">
      <h1 className="text-3xl font-semibold tracking-tight">Share your house</h1>
      <p className="mt-3 text-secondary-text">
        Send this link to your housemates on WhatsApp. Anyone with the link
        can join, so only send it to people in the house.
      </p>

      <div className="rule-dotted mt-8 pt-6">
        <p className="text-sm font-medium">House link</p>
        <p className="mt-1 break-all text-secondary-text">{fullLink}</p>
        <ButtonCopy text={fullLink} />
      </div>

      <div className="rule-dotted mt-6 pt-6">
        <p className="text-sm font-medium">Recovery code</p>
        <p className="mt-1 text-secondary-text">
          Keep this somewhere safe. It is the only way back in as manager if
          you lose your phone. It will not be shown again.
        </p>
        <p className="mt-2 break-all">{data.recoveryCode}</p>
        <ButtonCopy text={data.recoveryCode} />
      </div>

      <div className="mt-10 md:mt-12">
        <Link
          href="/house/settings"
          className={`${buttonVariants({ size: "lg" })} flex h-12 w-full items-center justify-center text-base`}
        >
          Set up my house
        </Link>
      </div>
    </main>
  );
}

function ButtonCopy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="mt-3 min-h-12 rounded-md border border-hairline px-4 text-sm font-medium active:bg-muted"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
