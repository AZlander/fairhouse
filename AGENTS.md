# AGENTS.md

FairHouse: a house bill splitter for the ILMUcode: Jom Bina hackathon. **Read `CONTEXT.md`, then `SYSTEM_DESIGN.md`, before doing anything.** `CONTEXT.md` holds the problem, rules, decisions, scope and open questions. `SYSTEM_DESIGN.md` holds the architecture, fairness engine, database, API and build order.

A parent `CLAUDE.md` in the home folder describes **Grove**, an unrelated Android app. Its project, build and architecture notes do not apply here.

## Who does what

- **ILMUcode:** writes the app code.
- **Claude Code:** system design and brainstorming only. No app code.
- **Other agents:** brainstorming and planning docs only, unless the builder says otherwise.
- **Credit:** README says the build was made with ILMUcode and that Claude Code was used for system design and brainstorming.

## Hard rules

1. Submit by 7 Dec 2026 night. The final deadline is 8 Dec, 11:59am MYT.
2. Never invent Real User evidence, usage, quotes or the house's real room data. Label sample data as invented.
3. No bank accounts, DuitNow IDs, payment QR codes, identity card numbers, emails or phone numbers in the app.
4. No real names or real house data in the code, seed data, or demo house. `CONTEXT.md` 2.1 and 6-8 hold real details: keep them out of a public repo.
5. No secrets in the repo. No chat screenshots, transfer receipts or bank details anywhere.
6. Keep git history intact: no squashing, force-pushing or backdating. Never amend or rebase a commit that has been pushed; if a commit missed files, make a new commit.
7. Credit third-party libraries and assets in the README.
8. Do not edit `terms.pdf`, `Additional Information.md` or `Rough Idea (bill splitter).md`.
9. Never expose the database to the internet (no public TCP domain), and never add maintenance or admin routes, or run shell commands from a route. If production needs fixing, stop and ask the builder first.
10. Before saying a screen looks right, check it on a phone-sized viewport of the live URL.
11. Never commit to `main`. Fixes go on the `bugfixes` branch and are merged into `main` only when the builder says merge, with a merge commit, after all tests pass with nothing skipped.

## Stack

Next.js (TypeScript) + Postgres, on Railway. Shared house link, no password accounts.

## Money rules

- Integer sen only. Shares sum to exactly the bill, except `up5` rounding, where the surplus is shown.
- Largest remainder for leftover sen; ties by stable person ID; exact arithmetic.
- Percentages must total 100 and custom amounts must total the bill, checked on the server.
- The fairness engine is pure functions with unit tests, including `SYSTEM_DESIGN.md` 5.7.

## Working style

- Must items before Should items (`CONTEXT.md` section 5).
- Small commits with clear messages.
- When a decision changes, update `CONTEXT.md` or `SYSTEM_DESIGN.md` at the same time.
- If something is listed under Open questions, ask the builder. Do not guess.
