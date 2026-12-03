# FairHouse

**Live URL:** https://fairhouse-production.up.railway.app

FairHouse is a bill splitter for people sharing a rented house where rooms are
not equal — shared or single, with or without air conditioning. It works out
what each housemate pays under the house's own rules and shows the reasoning
line by line, so nobody has to take the split on trust. Money is handled in
integer sen only, and shares always sum to exactly the bill.

FairHouse was built for the ILMUcode: Jom Bina hackathon. Houses are accessed
through a shared link; there are no password accounts.

This repository is **private during the build** and will be made public (or
shared with the judging account) for submission.

## Stack

- [Next.js](https://nextjs.org) 16 (TypeScript, App Router)
- [Prisma](https://www.prisma.io) 7 with PostgreSQL
- Deployed on [Railway](https://railway.app)

## Running locally

Prerequisites: Node.js 22+ and a PostgreSQL database.

1. Install dependencies:

   ```sh
   npm install
   ```

2. Create `.env` in the project root (see `.env.example`) and set
   `DATABASE_URL` to your PostgreSQL connection string:

   ```sh
   DATABASE_URL="postgresql://user:password@localhost:5432/fairhouse"
   ```

3. Generate the Prisma client and apply migrations:

   ```sh
   npx prisma generate
   npx prisma migrate deploy
   ```

4. Start the dev server:

   ```sh
   npm run dev
   ```

   The app runs at http://localhost:3000. The health check at
   `/api/health` runs a real query against the database and returns
   `{"ok":true}` when it is reachable.

`npm test` runs the engine tests everywhere. The database-backed server
tests need a separate throwaway database and are skipped otherwise:

```sh
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/fairhouse npm test
```

## Deployment on Railway

1. Push this repository to GitHub (keep the repository private — the repo
   does not contain house data, but planning notes with real details stay
   out of it).
2. In Railway, create a new project from the GitHub repo and add a PostgreSQL
   database.
3. Set the `DATABASE_URL` service variable to Railway's variable reference
   for the database, so the credential never appears in the repo.
4. The build runs `npm install`, `npx prisma generate` and `npm run build`;
   `npx prisma migrate deploy` runs before the app starts, applying any
   pending migrations.

## Credits

- Built with [ILMUcode](https://www.ilmu.ai/ilmucode/).
- [Claude Code](https://claude.com/claude-code) was used for system design
  and brainstorming only; no application code.
- Open-source libraries: [Next.js](https://nextjs.org) and its React
  ecosystem, [Prisma](https://www.prisma.io), the `pg` PostgreSQL driver,
  [TypeScript](https://www.typescriptlang.org), and the Geist font bundled
  with create-next-app.
- UI: [Tailwind CSS](https://tailwindcss.com) and
  [shadcn/ui](https://ui.shadcn.com). Typeface:
  [IBM Plex Sans](https://www.ibm.com/plex/) under the SIL Open Font
  License, served via next/font.
- Testing: [Vitest](https://vitest.dev) for the fairness-engine tests and
  [fast-check](https://github.com/dubzzz/fast-check) for property-based
  testing.
