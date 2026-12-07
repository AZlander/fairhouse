# FairHouse

**Live app:** https://fairhouse-production.up.railway.app
**Demo video:** https://youtu.be/e90hnXXOf-o

FairHouse splits house bills fairly when the rooms are not equal. Some
housemates share a room, some have their own, some have air conditioning and
some do not, so an equal split feels wrong. FairHouse works out what each
person pays under the house's own rules, then shows each person the reasoning
line by line under **"Why do I pay this?"**.

**Who it is for:** people renting a house together, where one housemate
collects the money and pays the bills, and the rooms are different.

Built for the ILMUcode: Jom Bina hackathon.

## Try it in one minute

1. Open the [live app](https://fairhouse-production.up.railway.app) on your
   phone.
2. Tap **Try demo**. You get your own copy of a sample house. Every person and
   amount in it is invented.
3. Open **Report** and tap **Why do I pay this?** on any person to see how
   their share was worked out.
4. Use **View as** to see the same month as a housemate sees it. Housemates
   see house totals, but not other people's amounts.
5. Try **Bills** (add a bill and see the preview before saving), **Swap** and
   **History**.

## What makes it fair

- **Rules that fit the house.** Each bill picks a method: equal, a rent
  adjustment per room, an AC pool or a fixed RM gap for AC rooms, a
  percentage, or custom amounts.
- **The reasoning is shown.** Every share comes with its working, for example
  "RM150.00 bill, minus RM20.00 that the 2 AC people pay extra = RM130.00,
  split by 3 = RM43.33 each".
- **Exact money.** All amounts are whole sen, never floating point. Shares
  always add up to exactly the bill. Leftover sen go to the largest
  remainders, and the person who gets one is told why. An optional "round up
  to 5 sen" mode shows the extra it collects.
- **The server checks everything.** Percentages must total 100%, custom
  amounts must total the bill, and no share can be negative.
- **Moving in and out.** Each person is placed in a room from the month they
  moved in. Bills for a month are split only among the people living there.
- **Payments.** The manager records who has paid. Unpaid and overpaid
  balances are both shown, so mistakes are easy to spot and undo.
- **Swap check.** Everyone sees what each room costs and picks the room they
  would rather have. If anyone prefers another room, the manager adjusts the
  prices and runs another round. It is a conversation aid, not a proof of
  fairness, and the app says so.
- **History.** Months can be closed so they stop changing, and reopened if
  needed. Past months stay readable.
- **Private by design.** No passwords or accounts: the house is shared with a
  link. The app stores no bank details, phone numbers or emails.

## Real user

FairHouse was used by a real shared house in December 2026. The housemate who
manages the bills set up the house (3 rooms, 6 people), entered the month's
electricity, wifi, water and rent, recorded all 6 payments and closed the
month. The person shown using a phone in the demo video is that real user,
and appears with their agreement.

During real use they found that an overpayment was hard to trace, and that the
move-in month in setup was not clear. The report now flags overpayments and
who made them, and the move-in month is labelled.

## Tests

128 automated tests, including property-based tests (fast-check) that check
the fairness engine on hundreds of random bills for each calculated split method: shares
always add up to exactly the bill, nobody pays a negative amount, and rounding
up to 5 sen never charges anyone less than their exact share.

```sh
npm test
```

The database-backed server tests need a separate throwaway database:

```sh
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/fairhouse npm test
```

Without it, those tests are skipped and only the engine tests run.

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

2. Copy `.env.example` to `.env` in the project root and fill in:

   ```sh
   DATABASE_URL="postgresql://user:password@localhost:5432/fairhouse"
   APP_URL="http://localhost:3000"
   ```

   `APP_URL` is the app's public address. It is used to build the house
   share links and redirects.

3. Generate the Prisma client and apply migrations:

   ```sh
   npx prisma generate
   npx prisma migrate deploy
   ```

4. Start the dev server:

   ```sh
   npm run dev
   ```

   The app runs at http://localhost:3000. The health check at `/api/health`
   runs a real query against the database and returns `{"ok":true}` when it
   is reachable.

## Deployment on Railway

1. Push this repository to GitHub.
2. In Railway, create a new project from the GitHub repo and add a PostgreSQL
   database.
3. Set these service variables:
   - `DATABASE_URL`: Railway's variable reference for the database, so the
     credential never appears in the repo.
   - `APP_URL`: the app's public Railway URL, for example
     `https://your-app.up.railway.app`.
4. The build runs `npm install`, `npx prisma generate` and `npm run build`.
   `npx prisma migrate deploy` runs before the app starts, applying any
   pending migrations.
5. Keep the database private. Do not give it a public TCP address.

## Credits

- Built with [ILMUcode](https://www.ilmu.ai/ilmucode/).
- [Claude Code](https://claude.com/claude-code) was used for system design,
  brainstorming, code review and editing the demo video; it wrote no
  application code.
- Framework and data: [Next.js](https://nextjs.org) and React,
  [Prisma](https://www.prisma.io), the `pg` PostgreSQL driver,
  [TypeScript](https://www.typescriptlang.org), and
  [Zod](https://zod.dev) (MIT) for input validation.
- UI: [Tailwind CSS](https://tailwindcss.com),
  [shadcn/ui](https://ui.shadcn.com), [Base UI](https://base-ui.com) (MIT),
  [class-variance-authority](https://cva.style) (Apache-2.0),
  [tw-animate-css](https://github.com/Wombosvideo/tw-animate-css) (MIT) and
  [Lucide](https://lucide.dev) icons (ISC). Typeface:
  [IBM Plex Sans](https://www.ibm.com/plex/) under the SIL Open Font
  License, served via next/font.
- Testing: [Vitest](https://vitest.dev) and
  [fast-check](https://github.com/dubzzz/fast-check) (MIT) for
  property-based tests.
- Demo video background music: [track from Pixabay Music](https://pixabay.com/music/corporate-explainer-buzz-431347/),
  used under the Pixabay Content License.
