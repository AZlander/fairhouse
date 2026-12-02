"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export default function RecoverPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recoveryCode: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "That code did not work");
        return;
      }
      router.push("/house");
    } catch {
      setError("That code did not work");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">Manager recovery</h1>
      <p className="mt-3 text-secondary-text">
        Enter the recovery code you saved when the house was created.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-6">
        <Field>
          <FieldLabel htmlFor="recovery-code">Recovery code</FieldLabel>
          <Input
            id="recovery-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            required
          />
        </Field>

        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy}>
          {busy ? "Checking..." : "Recover access"}
        </Button>
      </form>
    </main>
  );
}
