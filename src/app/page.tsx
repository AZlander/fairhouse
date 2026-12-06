import { connection } from "next/server";
import { buttonVariants } from "@/components/ui/button";
import { readSession } from "@/server/sessions";
import { isDemoHouse } from "@/server/demo";

// Returning visitors keep their session cookie for 60 days, so a house
// member who opens the site address gets a way back to their house
// instead of only "Create house" (no automatic redirect: the page is
// still the entry point for a fresh phone or browser).
export const instant = false;

export default async function Home() {
  await connection();
  const session = await readSession();
  const demo = session ? await isDemoHouse(session.houseId) : false;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-8 pt-10">
      <h1 className="text-4xl font-semibold tracking-tight">FairHouse</h1>
      <p className="mt-2 text-lg leading-relaxed text-secondary-text">
        Split house bills fairly, and show everyone why.
      </p>

      {/* Static example: invented numbers, what the report explains */}
      <div className="mt-6 rounded-lg border border-hairline bg-card p-4">
        <p className="text-xs text-secondary-text">Example</p>
        <div className="rule-dotted mt-2 pt-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium">Electricity</span>
            <span className="tnum">RM150.00</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span>Chong</span>
            <span className="tnum">RM43.33</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-secondary-text">
            Why? RM150.00 bill, minus RM20.00 that the 2 AC people pay extra
            = RM130.00, split by 3 = RM43.33 each
          </p>
        </div>
      </div>
      <p className="mt-1 text-xs text-secondary-text">All people and amounts above are invented.</p>

      <div className="rule-dotted mt-8 pt-6">
        <p className="leading-relaxed">
          Rooms are not equal &mdash; shared or single, with or without air
          conditioning. FairHouse works out what each housemate pays under
          your house&apos;s own rules: money in sen, split exactly, with the
          reasoning line by line. One shared link, no accounts.
        </p>
      </div>

      <div className="mt-auto space-y-3 pt-12">
        {session && (
          <a
            href="/house"
            className={`${buttonVariants({ size: "lg" })} flex h-12 w-full items-center justify-center text-base`}
          >
            {demo ? "Back to the demo" : "Open my house"}
          </a>
        )}
        <a
          href="/demo"
          className={`${buttonVariants({
            variant: session ? "default" : "outline",
            size: "lg",
          })} flex h-12 w-full items-center justify-center text-base`}
        >
          Try demo
        </a>
        <a
          href="/create"
          className={`${buttonVariants({ variant: "outline", size: "lg" })} flex h-12 w-full items-center justify-center text-base`}
        >
          Create house
        </a>
        <p className="mt-4 text-center text-sm text-secondary-text">
          Manager on a new phone?{" "}
          <a href="/recover" className="underline underline-offset-4">
            Use your recovery code
          </a>
        </p>
        <p className="text-center text-sm text-secondary-text">
          Built for the ILMUcode: Jom Bina hackathon.
        </p>
      </div>
    </main>
  );
}
