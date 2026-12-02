"use client";

// The house link and recovery code are shown exactly once, then dropped.
import { useEffect, useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

type NewHouse = { link: string; recoveryCode: string };

export default function CreateDonePage() {
  const [data, setData] = useState<NewHouse | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    const raw = sessionStorage.getItem("fh_new_house");
    if (raw) {
      setData(JSON.parse(raw));
      sessionStorage.removeItem("fh_new_house");
    }
    setOrigin(window.location.origin);
  }, []);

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

  const fullLink = `${origin}${data.link}`;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-16">
      <h1 className="text-3xl font-semibold tracking-tight">Your house is ready</h1>
      <p className="mt-3 text-secondary-text">
        Share this link with your housemates on WhatsApp. Anyone with the
        link can join, so only send it to people in the house.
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

      <div className="mt-auto pt-10">
        <Link
          href="/house"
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
      className="mt-3 min-h-12 rounded border border-hairline px-4 text-sm font-medium active:bg-muted"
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
