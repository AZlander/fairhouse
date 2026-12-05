# SYSTEM DESIGN: FairHouse

Version 1.1, 2 Dec 2026 (history added). Plan approved by the builder; details are open to change while building.
Read `CONTEXT.md` first for the problem and the hackathon rules.

**All people, rooms and amounts in this file are invented.** Real house data is entered through the app, never committed.

## 1. What it does

A house manager enters the month's bills. The app splits each bill by the house's rules, shows every person why they pay what they pay, tracks who has paid, keeps a **history** people can refer back to, and runs a **swap check**: "at these prices, which place would you choose?"

| Role | Can do |
|---|---|
| Manager | Everything: people, places, bills, rules, fees, payments, swap rounds, closing a month |
| Member (name claimed) | View bills, reports and history within section 5.8, answer swap checks |
| Link holder (no name yet) | Claim a name only |

Not in version 1: login accounts, payment processing, bill OCR, chatbot, mid-month moves (one place per person per month).

## 2. Architecture

```mermaid
flowchart LR
  P[Phone browser] -->|HTTPS| N[Next.js on Railway]
  subgraph N2[Inside Next.js]
    UI[Pages] --> API[Route handlers]
    API --> AUTH[Session and permission check]
    AUTH --> SVC[Services]
    SVC --> ENG[Fairness engine: pure functions]
    SVC --> ORM[Prisma]
  end
  N --- N2
  ORM --> DB[(Postgres on Railway)]
```

| Folder | Holds | Rule |
|---|---|---|
| `src/engine/` | Splits, rounding, report, swap summary | No database, UI or clock imports |
| `src/server/` | Sessions, permissions, services, database | Only place that touches Prisma |
| `src/app/` | Pages and route handlers | No money maths |
| `tests/` | Engine tests (section 5.7) | Run before every deploy |

One service and one database. Prisma and Zod (input validation) are suggestions; ILMUcode may pick equivalents.

## 3. Access without accounts

1. Creating a house makes two random secrets, 32 bytes each from a cryptographic source: a **house link** `/join/<token>` and a **manager recovery code**, shown once. The database stores only SHA-256 hashes.
2. Opening the link sets a session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) and redirects to `/house`, so the token is not kept in later URLs.
3. The visitor picks an unclaimed nickname. That name is then bound to this session.
4. A new phone: the manager presses "Reset claim" for a member, or enters the recovery code for their own access.
5. The manager can replace the house link. Old links stop working; existing sessions stay.

Anyone holding the link can join and read the house, so the screen says so plainly. Bills, reports and history need a claimed name. Limits: rate-limit `/join` and recovery attempts, send `noindex` and `Referrer-Policy: no-referrer`, and check the `Origin` header on every write.

## 4. Database

Money columns are integer sen. Percent columns are basis points (10000 = 100%). Months are text `YYYY-MM`. Every table except `house` has `house_id`, and every query filters by the session's house.

| Table | Columns |
|---|---|
| `house` | id, name, link_hash, recovery_hash, rounding (`exact` or `up5`), is_demo, expires_at (demo only), created_at |
| `place` | id, label, has_ac, sort. A living room with beds is a place. |
| `person` | id, nickname, sort, active |
| `occupancy` | id, person_id, place_id, from_month, to_month (nullable). No overlaps per person. |
| `session` | id, token_hash, person_id (nullable), is_manager, expires_at |
| `rent_adjustment` | id, place_id, amount_sen (signed, per person), from_month |
| `bill` | id, month, type, label, amount_sen (> 0), method, config (JSON), version |
| `bill_member` | bill_id, person_id, percent_bp (nullable), custom_sen (nullable) |
| `bill_share` | bill_id, person_id, amount_sen, lines (JSON). Unique per bill and person. |
| `fee` | id, person_id, label, amount_sen (> 0), from_month, to_month (nullable) |
| `payment` | id, month, person_id, amount_sen (> 0), marked_at, marked_by_session |
| `house_month` | id, month, source (`live` or `recorded`), status (`open` or `closed`), complete (recorded months), note, report (JSON, frozen copy), closed_at. Unique per house and month. |
| `audit_event` | id, month, session_id, action, before (JSON), after (JSON), created_at |
| `swap_round` | id, month, number, status (`open` or `closed`), prices (JSON), created_at |
| `swap_choice` | round_id, person_id, place_id. Unique per round and person. |

- Bill types: `rent`, `electricity`, `water`, `wifi`, `groceries`, `other`.
- A bill and its shares are written in one transaction. Changing occupancy, adjustments or rounding recalculates **open live** months only. Closed and recorded months are never recalculated.
- **Never add** columns for bank accounts, DuitNow IDs, payment QR codes, identity cards, emails or phone numbers.

## 5. Fairness engine

### 5.1 Methods

| Method | Used for | Config |
|---|---|---|
| `equal` | Water, wifi, groceries, anything | Members only |
| `adjusted` | Rent | RM adjustment per person, taken from their place |
| `pools` | Electricity (house's current rule) | shared, AC and non-AC percent |
| `gap` | Electricity, when the house sets an RM difference | gap in sen |
| `percent` | Override | percent per member |
| `custom` | Override | amount per member |
| `record` | Bills in recorded past months | None. No shares are calculated. |

### 5.2 Formulas

`B` = bill in sen, `n` = members, `a` = members whose place has AC.

```
equal     share = B / n

adjusted  base  = (B - sum of members' adjustments) / n
          share = base + own adjustment

pools     AC person     = B*shared%/n + B*ac%/a
          non-AC person = B*shared%/n + B*nonac%/(n - a)

gap       base          = (B - a*gap) / n
          non-AC person = base
          AC person     = base + gap
```

The screen shows the **AC gap** in ringgit for `pools` too, so percentages are never the only thing people see.

### 5.3 Rounding

- Keep each exact share as a fraction or big integer. Never use floats.
- `exact` (default): floor every share, then give leftover sen to the largest remainders; ties go to the lower person `sort`, then ID. Shares total exactly `B`.
- `up5`: round each exact share up to the next 5 sen. The surplus is shown in the report. `custom` ignores rounding.

### 5.4 Validation (server side, block the save)

| Rule | Message idea |
|---|---|
| At least one member | Choose at least one person |
| Percent totals exactly 10000 bp, pools too | Percentages must total 100% |
| Custom totals exactly the bill | Amounts are RM x short or over |
| No share below 0 | This makes someone's share negative |
| Non-zero pool has people | Nobody is in the AC pool |
| `gap` needs someone with and someone without AC | Use Equal instead |
| Amount has at most 2 decimals | Enter ringgit and sen |
| Month is not closed | This month is closed |

### 5.5 Report

Per person: `due = shares + active fees`, `paid`, `balance = due - paid`. Fees are separate lines and never change shares.

For the house, show **bills total, shares total, fees total, rounding surplus, and collected so far**. The difference between what is charged and the bills is always visible.

"Why do I pay this?" prints the stored `lines`, for example: `Shared 40%: RM60.00 between 5 people: RM12.00`, `AC 30%: RM45.00 between 2 people: RM22.50`. Lines whose arithmetic involves a subtraction show it: `RM150.00 bill, minus RM20.00 that the 2 AC people pay extra (RM10.00 each) = RM130.00, split by 3 = RM43.33 each`, `RM1,000.00 rent, minus RM30.00 of room differences = RM970.00, split by 5 = RM194.00 each`, then the person's own `Master: +RM20.00` or `+RM10.00 because your room has AC`. Leftover sen show only to the person who received one, as `+RM0.01 so everyone's shares add up to exactly the bill`. The formatter must read lines stored by older versions without crashing.

### 5.6 Swap check

1. Manager opens a round for a month. The app saves each place's **price**: the average per-person share of rent, electricity, water and wifi in that place, rounded down to the sen. Groceries and fees are left out, since they do not belong to the place.
2. Each person sees the prices and picks one place. Picking their own means "I am happy with mine".
3. The manager closes the round. The app shows how many chose their own place and how many chose each other place.
4. Everyone chose their own: label the prices **no one prefers another place**. Otherwise the manager changes a rent adjustment or the AC gap (try RM5 steps) and opens the next round. Rounds are kept, so round 1 and round 2 can be compared.

Show counts only, after closing. Say these limits in the UI:

- In a small house people may still guess who chose what, especially for a one-person place.
- It is a conversation aid. It does not prove fairness, and people can answer tactically.
- A round with missing answers shows "x of n answered" and never claims agreement.

### 5.7 Acceptance tests (invented demo house)

Five people in order A-E. Master (AC): A, B. Regular: C, D. Single: E.

| Test | Input | Expected, A to E |
|---|---|---|
| T1 | Rent RM1,000, `adjusted`, Master +20, Single -10 | 214.00, 214.00, 194.00, 194.00, 184.00 |
| T2 | Electricity RM150, pools 40/30/30 | 34.50, 34.50, 27.00, 27.00, 27.00 |
| T3 | Electricity RM100.01, pools 40/30/30 | 23.01, 23.00, 18.00, 18.00, 18.00 |
| T4 | Electricity RM150, gap RM10 | 36.00, 36.00, 26.00, 26.00, 26.00 |
| T5 | Water RM63.01, equal, `exact` | 12.61, 12.60, 12.60, 12.60, 12.60 |
| T6 | Water RM63.01, equal, `up5` | 12.65 each, surplus 0.24 |
| T7 | Groceries RM50, members A, B, E | A 16.67, B 16.67, E 16.66 |
| T8 | Wifi RM120, equal | 24.00 each |
| T9 | Month: T1 + T2 + T5 + T7 + T8, fee RM20 on C | 301.78, 301.77, 277.60, 257.60, 264.26; total 1,403.01 |
| T10 | Swap prices for T9's month | Master 285.10, Regular 257.60, Single 247.60 |
| T11 | Percent totals 99.99%; custom 1 sen short; pools with no AC people | Each rejected |

| T12 | Close T9's month, then change the Single adjustment to -30 | T9's report is unchanged |
| T13 | Reopen it | Recalculates with -30: dues 305.78, 305.77, 281.60, 261.60, 248.26 (total still 1,403.01); old report kept in `audit_event` |
| T14 | Recorded month: bills RM200, payments RM205, complete | Shows RM5.00 over; no shares, no "Why do I pay this?" |
| T15 | Same month, marked incomplete | Shows "Incomplete record"; no over or short figure |
| T16 | Person whose occupancy starts after that month | House totals only; individual amounts refused by the server |

Also test as a property: for random bills and members in `exact` mode, shares always total the bill and none is negative.

### 5.8 History

| | Live month | Recorded month |
|---|---|---|
| Comes from | Bills entered in FairHouse | Old records, typed in later |
| Shows | Bills, shares, fees, payments, reasoning | Bill totals and what people actually paid |
| Label | "Open, may change" or "Closed" | "Recorded before FairHouse" |

- **History page:** each month with bills total, collected, paid count and label.
- **Month detail:** the full report. Closed months are read from the frozen copy.
- **My history:** one person's due and paid for each month. Recorded months show paid only.
- **Close and reopen:** manager only. Closing warns if people are unpaid. Reopening keeps the old report in `audit_event`, and the month shows "Reopened on <date>".
- **Recorded months** can be saved a bit at a time. Until the manager marks one complete, show "Incomplete record" and hide any over or short figure. Never fill gaps with estimates.
- **Who sees what:** the manager sees everything. Others see house totals for every month, but individual amounts (shares, payments, fees, swap counts) only for months they have an occupancy. Enforce this on the server.
- **Moving out:** set the occupancy end month and make the person inactive. Their history stays.
- **Print or save as PDF:** the browser's print view (Should).
- **Change log:** bill edits with old and new amounts (Should). Close and reopen events are always logged.

Old records may come from chats. Type in amounts only: never upload chat screenshots, transfer receipts or bank details.

## 6. User flows

### First month

```mermaid
sequenceDiagram
  participant M as Manager
  participant A as App
  participant H as Housemate
  M->>A: Create house, places, people
  A-->>M: House link and recovery code
  M->>H: Share link in WhatsApp
  H->>A: Open link, pick own name
  M->>A: Enter bills after they arrive
  A->>A: Split, validate, save shares
  H->>A: Open "Why do I pay this?"
  H-->>M: Pays outside the app
  M->>A: Mark as paid
```

### Looking something up

```mermaid
flowchart LR
  A[History] --> B[Pick a month]
  B --> C{Lived there that month?}
  C -->|Yes| D[Full report and reasons]
  C -->|No| E[House totals only]
```

### Swap check

```mermaid
flowchart TD
  A[Open round, freeze prices] --> B[Each person picks a place]
  B --> C[Manager closes round]
  C --> D{Everyone answered and chose own place?}
  D -->|Yes| E[No one prefers another place]
  D -->|No| F[Manager adjusts rent or AC gap]
  F --> A
```

### Judge

Open the live URL, press **Try demo**, land in a fresh private copy of the demo house with a manager view and a "view as" switch. No setup. Each visitor gets their own copy, which expires after 7 days. The demo house includes one open month, one closed month and one recorded month, all labelled invented, so judges can try history.

## 7. Screens (phone first)

| Path | Content |
|---|---|
| `/` | What it is, Create house, Try demo |
| `/join/[token]` | Sets session, redirects |
| `/house/claim` | Pick your name, plus the link warning |
| `/house` | Month picker, my total, paid or unpaid, open swap check |
| `/house/bills` | List; manager adds, edits, deletes |
| `/house/bills/[id]` | Method, members, live preview of everyone's share before saving |
| `/house/report` | Everyone's totals, breakdown, house totals, copy WhatsApp text |
| `/house/history` | Months list, my history, add a past month (manager) |
| `/house/history/[month]` | Month detail, close or reopen (manager), print |
| `/house/swap` | Prices, choose, results, previous rounds |
| `/house/settings` | Places, people, adjustments, fees, rounding, reset claims, delete house |

Use large tap targets, RM with two decimals, and plain words. English first; BM toggle only if time allows.

## 8. API routes

All under `/api`. The house always comes from the session, never from the request body. `M` = manager, `P` = any claimed person, `S` = any session in the house.

| Method and path | Who | Purpose |
|---|---|---|
| POST `/houses` | public | Create house, returns link and recovery code once |
| POST `/demo` | public | Create a demo copy and session |
| POST `/recover` | public | Recovery code to manager session |
| POST `/house/link` | M | Replace house link |
| POST `/claims` | S | Claim a nickname |
| DELETE `/claims/:personId` | M | Reset a claim |
| POST, PATCH, DELETE `/places`, `/people`, `/occupancies`, `/adjustments`, `/fees` | M | Setup |
| PATCH, DELETE `/house` | M | Rounding and name; delete house and all its data |
| GET `/bills?month=` | P | List, limited by 5.8 |
| POST `/bills/preview` | M | Shares without saving |
| POST `/bills`, PATCH, DELETE `/bills/:id` | M | CRUD |
| GET `/report?month=` | P | Report, limited by 5.8; frozen copy if closed |
| GET `/history` | P | Months list |
| GET `/history/me` | P | Own due and paid by month |
| POST `/months` | M | Add a recorded past month |
| PATCH `/months/:month` | M | Note, complete flag (recorded only) |
| POST, DELETE `/payments` | M | Mark or undo paid |
| POST `/months/:month/close`, `/months/:month/reopen` | M | Freeze or reopen, always logged |
| GET `/months/:month/events` | M | Change log (Should) |
| POST `/swap-rounds`, POST `/swap-rounds/:id/close` | M | Open, close |
| PUT `/swap-rounds/:id/choice` | P | Own choice, only while open |
| GET `/swap-rounds?month=` | P | Prices; counts only after closing |

Errors: 400 invalid, 401 no session, 403 wrong role, 404 not in this house, 409 closed month or stale `version`, 429 too many attempts.

Do not hard-delete a person who has shares: set `active` to false.

## 9. Build order for ILMUcode

Start every session with: *"Read AGENTS.md, CONTEXT.md and SYSTEM_DESIGN.md before doing anything."*

| Day | Step | Done when |
|---|---|---|
| 2 Dec | Create the app, database and Railway deploy | Live URL opens and reads the database |
| 3 Dec | `src/engine` and tests | T1-T11 and the property test pass (T12-T16 come with history) |
| 4 Dec | Sections 3, 4; setup screens; bills CRUD with preview | Two phones can join one house |
| 5 Dec | Report, payments, fees, month close | **Friend enters a real month**; T12-T13 pass |
| 6 Dec | Swap check first, then demo house, then history and recorded months | Housemates answer round 1; demo works in a private window; T14-T16 pass |
| 7 Dec | Fixes, README, evidence, video, submit | Submitted at night |

If late, cut in this order: change log, print view, BM toggle, WhatsApp text, recorded months, replace link. Keep `up5`: the real house uses it (decided 2 Dec). Keep the report, swap check, demo, month close and a basic history page.

## 10. Risks

| Risk | Response |
|---|---|
| Housemates do not answer the swap check | Share the link early; show "x of n answered" honestly |
| A real report reads as accusing someone | Let the friend check figures and fees before sharing it |
| Railway free month ends before Finals | Check limits on signup; know the cost by 7 Dec |
| Personal data in the video | Record on the demo house, or get agreement first |
| Old records take time to find | Optional. Aim for one or two past months, marked incomplete if needed |
| Link forwarded outside the house | Replace link, reset claims |

## 11. Waiting on the friend (does not block building)

- The new-tenant fee: amount, reason, end date
- How the current combined rent amount is worked out
- The AC gap and rent adjustments the house wants
