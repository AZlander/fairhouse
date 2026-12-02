import { NextResponse } from "next/server";
import { prisma } from "@/server/db";

// No "use cache" here: with cacheComponents enabled, this route handler is
// always dynamic, so the database query is never pre-rendered or cached.

export async function GET() {
  try {
    await prisma.house.count();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { ok: false },
      { status: 500 }
    );
  }
}
