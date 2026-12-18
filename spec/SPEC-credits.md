# Spec: credits - Admuvo V1

Status: approved (2026-12-16)
Module: `credits` (see `spec/capability-map.md`). Depends on: `workspaces`.
Inherits Tech Stack, Commands, Project Structure, Code Style, Testing Strategy and Boundaries from
`spec/SPEC-workspaces.md`; only deltas are listed here.

## Objective
Charge for generative AI work fairly and **never twice**: not on double clicks, retries, concurrent
requests, crashes or stuck jobs. Every charge and refund is visible to the workspace, and the whole app
stops spending before the Cloudinary plan runs out.

Later modules use this module through four calls and never touch the ledger themselves:
`reserve()` before paid work, `settle()` after it, `getBalance()` and `getActivity()` for the UI.

## Rules (from IDEA.md)
| Setting | Value | Config (env, with these defaults) |
|---|---|---|
| Personal workspace monthly allowance | 20 | `CREDITS_PERSONAL_MONTHLY` |
| Org workspace monthly allowance (shared) | 30 | `CREDITS_ORG_MONTHLY` |
| Welcome bonus (once per user, personal workspace only) | 10 | `CREDITS_WELCOME_BONUS` |
| Budget guard pauses paid AI at this % of Cloudinary monthly credits | 90 | `CLOUDINARY_BUDGET_PAUSE_PERCENT` |
| Stuck receipt timeout | 5 min | `RECEIPT_STUCK_MINUTES` |

Price table (`lib/credits/prices.ts`, the only place prices live):
| Paid action | Credits | Why (Cloudinary transformations) |
|---|---|---|
| `concept` (one concept) | 2 | background replace = 230 |
| `background` (chat edit) | 2 | background replace = 230 |
| `remove_object` | 1 | generative remove = 50 |
| `recolor` | 1 | generative recolor = 50 |

Everything else is free and never calls `reserve()`: standard edits (lighting, color, filters,
sharpen, vignette, crop/zoom/flip), headline and suggestions, resize, download, no-op messages.

- Monthly allowances reset on the 1st (UTC): **unused monthly credits expire**; the welcome bonus never
  expires. Spending uses monthly credits first, then bonus credits.
- At 0 credits, paid actions fail with `insufficient_credits` and the reset date; free actions work.

## Module design

### Data
```prisma
model CreditEntry {                 // append-only ledger; balance = SUM(amount)
  id          String       @id @default(cuid())
  workspaceId String
  kind        CreditKind
  bucket      CreditBucket          // MONTHLY or BONUS
  amount      Int                   // + grant/refund, - reserve/expire
  receiptId   String?               // set for RESERVE / REFUND
  grantKey    String?      @unique  // e.g. "monthly:<workspaceId>:2026-12", "welcome:<clerkUserId>"
  actorUserId String?
  createdAt   DateTime     @default(now())
  @@unique([receiptId, kind, bucket]) // at most one reserve and one refund per receipt and bucket
  @@index([workspaceId, createdAt])
}
enum CreditKind   { GRANT_MONTHLY GRANT_WELCOME EXPIRE RESERVE REFUND }
enum CreditBucket { MONTHLY BONUS }

model Receipt {                     // one per paid action
  id             String        @id @default(cuid())
  workspaceId    String
  actorUserId    String
  idempotencyKey String                // created by the browser once per click (per concept: "<key>:<n>")
  action         PaidAction
  cost           Int
  status         ReceiptStatus @default(WAITING)
  failureReason  String?
  projectId      String?
  createdAt      DateTime      @default(now())
  settledAt      DateTime?
  @@unique([workspaceId, idempotencyKey])
  @@index([status, createdAt])
}
enum PaidAction    { CONCEPT BACKGROUND REMOVE_OBJECT RECOLOR }
enum ReceiptStatus { WAITING DONE FAILED }
```
A migration adds a Postgres trigger that rejects `UPDATE` and `DELETE` on `CreditEntry`, so the ledger
is append-only even if application code is wrong.

### How a charge works
`reserve(ctx, { action, idempotencyKey, projectId })`, in **one** transaction:
1. Lock the workspace row (`SELECT ... FOR UPDATE`) so charges for one workspace run one at a time.
2. If a receipt with this `idempotencyKey` exists in this workspace: return it unchanged
   (`replayed: true`). Same key with a different action -> `key_conflict`.
3. Roll the month over if needed: write `EXPIRE` for leftover monthly credits and this month's
   `GRANT_MONTHLY` (its `grantKey` makes it happen once). First call for a personal workspace also
   writes the `GRANT_WELCOME` once per user.
4. Budget guard: if Cloudinary usage is at or above the pause %, return `budget_paused`.
5. Price from the price table; if balance < price, return `insufficient_credits` with `resetsAt`.
6. Create the `Receipt` (WAITING) and `RESERVE` entries (monthly bucket first, then bonus).

`settle(receiptId, outcome)`:
- `done`: `UPDATE ... SET status=DONE WHERE id=? AND status=WAITING`. The reserved credits stay spent.
- `failed`: same conditional update to FAILED; **only if it changed a row**, write `REFUND` entries
  that mirror the receipt's `RESERVE` entries, in the same transaction. A receipt changes status once,
  so a refund can never happen twice. Refunded monthly credits from a past month count as this month's
  monthly credits.

`sweepStuck({ workspaceId? })`: settles as `failed` (reason `timeout`) every WAITING receipt older than
the stuck timeout. It runs:
- daily via Vercel Cron (Hobby plan) at `app/api/cron/daily/route.ts` (one daily job; projects adds its asset cleanup to it), which requires the
  `Authorization: Bearer ${CRON_SECRET}` header, over all workspaces; and
- for the active workspace at the start of every `getBalance()` / `getActivity()` call.

### Budget guard
`lib/credits/budget.ts` reads Cloudinary's Admin API usage (credits used vs plan limit), caches it for
5 minutes, and reports `paused` at or above the configured %. If Cloudinary's usage call fails, it uses
the last known value for up to 1 hour; with nothing known it allows the action and logs a warning
(failing closed would block every user on a Cloudinary hiccup).

### Read side
- `getBalance(ctx)` -> `{ total, monthly, bonus, resetsAt, paused }`.
- `getActivity(ctx, { cursor })` -> newest first, 50 per page: date, who, action, project, amount,
  receipt status; refunds and expiries shown as their own rows. Members and admins can both view it.

## New env vars
`CREDITS_PERSONAL_MONTHLY`, `CREDITS_ORG_MONTHLY`, `CREDITS_WELCOME_BONUS`,
`CLOUDINARY_BUDGET_PAUSE_PERCENT`, `RECEIPT_STUCK_MINUTES` (all optional, defaults above) and
`CRON_SECRET` (required in production). `CLOUDINARY_URL` is required here for the usage check.

## Success Criteria
Integration tests run against real Postgres; Cloudinary usage is faked. Test names quote the ID.
- **CR-1** (integration) Double click: two concurrent `reserve()` calls with the same key create one
  receipt and one charge, and both return the same receipt.
- **CR-2** (integration) Retry: calling `reserve()` again with a used key returns the original receipt
  (`replayed: true`) and charges nothing, whatever its status. Same key with a different action
  returns `key_conflict`.
- **CR-3** (integration) Concurrency: a workspace with 2 credits gets 5 concurrent `reserve()` calls
  for 1-credit actions with different keys; exactly 2 succeed, 3 return `insufficient_credits`, and the
  balance ends at 0, never below.
- **CR-4** (integration) Failure refund: `settle(failed)` restores exactly the reserved credits to the
  same buckets; calling it again, or concurrently, refunds only once.
- **CR-5** (integration) `settle(done)` then `settle(failed)` (or the reverse) changes nothing on the
  second call: no refund after done, no charge after failed.
- **CR-6** (integration) Sweeper: a WAITING receipt older than 5 minutes becomes FAILED with reason
  `timeout` and is refunded; one younger than 5 minutes is untouched; a sweep racing `settle(done)`
  ends in exactly one final status with at most one refund.
- **CR-7** (integration) Monthly grant: the first `reserve()` or `getBalance()` in a new month writes
  exactly one grant, also under 10 concurrent calls; leftover monthly credits are expired; bonus
  credits carry over.
- **CR-8** (integration) Welcome bonus: granted once per user, to the personal workspace only; org
  workspaces never get one; a second personal-workspace call grants nothing.
- **CR-9** (unit + integration) Spend order: a charge uses monthly credits before bonus credits and
  may span both; its refund returns each part to its own bucket.
- **CR-10** (unit) Prices: `concept` 2, `background` 2, `remove_object` 1, `recolor` 1; `reserve()`
  rejects any action not in the price table, so free actions can't be charged.
- **CR-11** (integration) Insufficient credits returns `insufficient_credits` with `resetsAt` = the 1st
  of next month 00:00 UTC, and creates no receipt and no ledger entry.
- **CR-12** (unit + integration) Budget guard: usage at or above the pause % returns `budget_paused`
  with no receipt; below it, charges go ahead; with Cloudinary's usage call failing, a cached value up
  to 1 hour old is used, and with none the charge is allowed and a warning logged.
- **CR-13** (integration) Isolation: `reserve()` only ever charges `ctx.workspaceId`; `getBalance()`
  and `getActivity()` never include another workspace's entries; an idempotency key from workspace A
  replayed in workspace B creates a separate receipt there.
- **CR-14** (integration) Activity log: entries newest first with actor, action, project, amount and
  status; refunds and expiries listed; pages of 50 with a working cursor.
- **CR-15** (integration) Cron route: without the correct `CRON_SECRET` it returns 401 and sweeps
  nothing; with it, it sweeps stuck receipts across all workspaces.
- **CR-16** (integration) Append-only: a raw SQL `UPDATE` or `DELETE` on `CreditEntry` fails because
  of the trigger.
- **CR-17** (unit) Config: allowances, bonus, pause % and timeout read from env with the defaults above;
  a non-numeric or negative value fails startup with the variable's name.

## Boundaries (deltas)
- **Always:** go through `reserve()` / `settle()` for every paid action; give each concept its own key.
- **Never:** write `CreditEntry` rows outside `lib/credits/`; let the client send a price or cost.
- **Ask first:** changing a price or allowance default; changing the trigger.

## Out of Scope (Deferred)
- Paid plans, top-ups and Clerk Billing - no billing in V1.
- Per-user spending limits inside an org - small teams share one pool in V1.
- Admin "gift credits" tooling - not needed until there are paying users.
- Exact matching of our credits to Cloudinary transformation counts - the price table is an
  approximation; the budget guard is the real safety net.

## Open Questions
1. Does your Cloudinary free plan allow generative AI? I'll check in your account during the build
   (with the Cloudinary tools, read-only). If not, generation can't work until the plan changes.
2. ~~Expiring unused monthly credits (no rollover)?~~ Resolved 2026-12-16: approved, unused monthly
   credits expire.
