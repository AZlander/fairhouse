// TEMPORARY one-off maintenance route: resolves the failed migration state
// from inside the Railway network. Deleted immediately after use.
import { NextResponse } from "next/server";
import { getPrisma } from "@/server/db";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(exec);

export async function POST() {
  try {
    const { stdout, stderr } = await run("npx prisma migrate resolve --rolled-back 20261203044406_full_schema");
    return NextResponse.json({ ok: true, stdout, stderr: stderr.slice(0, 500) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e).slice(0, 500) }, { status: 500 });
  }
}
