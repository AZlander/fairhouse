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
            variant: session ? "outline" : "default",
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
        <div className="pt-6">
          <p className="text-sm font-semibold">Already have a house?</p>
          <a
            href="/recover"
            className={`${buttonVariants({ variant: "outline", size: "lg" })} mt-3 flex h-12 w-full items-center justify-center text-base`}
          >
            Recover my house
          </a>
          <p className="mt-2 text-sm leading-relaxed text-secondary-text">
            Manager on a new phone: use your recovery code. Housemates: open
            the house link from your group chat.
          </p>
        </div>
        <p className="pt-6 text-center text-sm text-secondary-text">
          Built for the ILMUcode: Jom Bina hackathon.
        </p>
      </div>
    </main>
  );
}
