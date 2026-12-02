// Section 3: opening the link sets the session cookie and redirects to
// /house, so the token is not kept in later URLs.
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { findHouseIdByLinkToken } from "@/server/houses";
import { createSession, setSessionCookie } from "@/server/sessions";

// Sets cookies: never prerendered.
export const instant = false;

export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  const houseId = await findHouseIdByLinkToken(token);

  if (!houseId) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-start justify-center px-6">
        <h1 className="text-2xl font-semibold">Link not recognised</h1>
        <p className="mt-3 text-secondary-text">
          This link does not match any house. Ask the house manager to share
          the link again.
        </p>
      </main>
    );
  }

  const sessionToken = await createSession(houseId, false);
  await setSessionCookie(sessionToken);
  redirect("/house");
}
