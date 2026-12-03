import { buttonVariants } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-16">
      <h1 className="text-4xl font-semibold tracking-tight">FairHouse</h1>
      <p className="mt-3 text-lg leading-relaxed text-secondary-text">
        Fair shares for shared houses, with the reasoning visible.
      </p>

      <div className="rule-dotted mt-10 pt-6">
        <p className="leading-relaxed">
          Sharing a rented house where rooms are not equal &mdash; shared or
          single, with or without air conditioning? FairHouse works out what
          each housemate pays under your house&apos;s own rules, and shows
          every person why they pay what they pay.
        </p>
      </div>

      <ul className="mt-6 space-y-2 text-secondary-text">
        <li>Money in sen, split exactly. Shares always total the bill.</li>
        <li>A report that explains each share, line by line.</li>
        <li>One shared link for the house. No accounts, no passwords.</li>
      </ul>

      <div className="mt-auto space-y-3 pt-12">
        <a
          href="/create"
          className={`${buttonVariants({ size: "lg" })} flex h-12 w-full items-center justify-center text-base`}
        >
          Create house
        </a>
        <a
          href="/demo"
          className={`${buttonVariants({ variant: "outline", size: "lg" })} flex h-12 w-full items-center justify-center text-base`}
        >
          Try demo
        </a>
        <p className="mt-4 text-center text-sm text-secondary-text">
          Built for the ILMUcode: Jom Bina hackathon.
        </p>
      </div>
    </main>
  );
}
