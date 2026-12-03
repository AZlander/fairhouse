// The "Try demo" landing: creates a fresh private demo copy (a manager
// session), then drops the visitor straight into the house. Works in a
// private window with no cookies.
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createDemoHouse } from "@/server/demo";
import { setSessionCookie } from "@/server/sessions";

export const instant = false;

export default async function DemoPage() {
  await connection();
  const { sessionToken } = await createDemoHouse();
  await setSessionCookie(sessionToken);
  redirect("/house");
}
