"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export default function CreateHousePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/houses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Could not create the house");
        return;
      }
      // The link and recovery code are shown once; store them for the
      // next screen via sessionStorage (never a URL).
      sessionStorage.setItem("fh_new_house", JSON.stringify(data));
      router.push("/create/done");
    } catch {
      setError("Could not create the house");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">Create house</h1>
      <p className="mt-3 text-secondary-text">
        Name your house. You become the bill manager.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-6">
        <Field>
          <FieldLabel htmlFor="house-name">House name</FieldLabel>
          <Input
            id="house-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Taman Melati"
            required
            maxLength={60}
            autoComplete="off"
          />
        </Field>

        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy}>
          {busy ? "Creating..." : "Create house"}
        </Button>
      </form>
    </main>
  );
}
