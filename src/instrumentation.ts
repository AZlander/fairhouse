// Runs once when the Next.js server starts. Retries the one-off rewrite
// of stored "Why do I pay this?" lines for open live months; the database
// may not be reachable on the first boot attempt. No routes and no shell
// (AGENTS.md rule 9). Skipped without DATABASE_URL (tests, edge runtime).
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.DATABASE_URL) return;

  const { rewriteOpenLiveLines } = await import("./server/bills");

  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await rewriteOpenLiveLines();
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const transient = /connect|ECONN|timeout|ECONNREFUSED/i.test(message);
      if (attempt === 5 || !transient) {
        console.error("rewriteOpenLiveLines failed:", err);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}
