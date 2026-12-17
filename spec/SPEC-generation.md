# Spec: generation - AdMuse V1

Status: approved (2026-12-17)
Module: `generation` (see `spec/capability-map.md`). Depends on: `projects`, `credits`.
Inherits Tech Stack, Commands, Project Structure, Code Style, Testing Strategy and Boundaries from
`spec/SPEC-workspaces.md`; only deltas are listed here.

## Objective
On a project page the user describes the ad (or taps a scene preset), picks 1-4 concepts, sees the
cost, and gets that many different scenes built around their real product. Concepts appear one by one.
Each concept is charged on its own, and a concept that fails, is refused or takes over 60 s is refunded
without touching the others. Each finished concept is saved as its own Cloudinary image, ready to be
picked and refined in `chat-editing`.

## Rules (from IDEA.md)
| Setting | Value | Config (env, with this default) |
|---|---|---|
| Concepts per run | 1-4, default 4 | - |
| Price | 2 credits per concept (credits price table, `concept`) | - |
| Timeout per concept | 60 s | `CONCEPT_TIMEOUT_SECONDS` |
| Concepts in progress per workspace | at most 4 | - |
| Description | 3-300 characters | - |

- The product's pixels are never changed: the only generative step is background replace.
- Picking a concept, and every edit after it, belong to `chat-editing`. This module stops at saved
  concepts.

## Module design

### Describe step
- **Scene presets** live in `lib/generation/presets.ts`: Studio white, Marble luxury, Cozy kitchen,
  Outdoor lifestyle, Holiday, Bold color pop. Tapping one fills the description box with its text,
  which the user can edit. A preset is only a starting text; it has no other effect.
- A count picker (1-4) shows the cost (`count x 2`) and the balance. Counts the balance can't cover are
  disabled, with the reset date. The server still checks every concept on its own.

### Prompt and transformation (our code only)
`lib/generation/prompt.ts` builds the Cloudinary prompt from the description:
- trim and collapse spaces;
- keep only letters, digits, spaces and `. ' -` (commas and slashes break Cloudinary URLs, so they
  become spaces);
- reject if under 3 or over 300 characters;
- add a fixed **variation** per concept slot so the concepts differ (slot 1 "soft natural light",
  slot 2 "dramatic studio lighting", slot 3 "warm golden hour", slot 4 "clean minimal composition")
  and a fixed `seed` per slot (1-4), so a retry of a slot looks the same.

`lib/generation/transform.ts` turns that into the transformation, for example
`e_gen_background_replace:prompt_<url-encoded text>;seed_<n>`, plus the shadow step if the build spike
approves it (Open Question 1). No model and no client ever supplies transformation text.

### Running a concept
The browser starts each concept with its own `fetch` to the Route Handler
`POST /api/projects/[projectId]/concepts`. A Route Handler is used because Next.js runs Server Actions
from one client one at a time, which would stop concepts from running in parallel. The body carries
`{ runKey, slot, description, presetId? }`; `runKey` is made by the browser once per Generate click.

For each request the handler:
1. Checks auth, `getProject(ctx, projectId)` (not found for other workspaces), the description, and
   the 4-in-progress cap (`busy`).
2. Calls `reserve(ctx, { action: 'concept', idempotencyKey: '<runKey>:<slot>', projectId })`.
   - On a replayed key it returns the existing concept instead of starting again.
   - `insufficient_credits` and `budget_paused` are returned to the card without a concept being made.
3. Creates the `Concept` row (PENDING) with its receipt id.
4. Generates: requests the derived image URL of the project's original with the transformation.
   While Cloudinary answers 423 (still generating), it waits 2 s and tries again, until the 60 s
   timeout.
5. On success, uploads that result as its own asset `admuse/<workspaceId>/<projectId>/concepts/<conceptId>`,
   marks the concept READY with the public id and size, and calls `settle(done)`.
6. On error, refusal or timeout: marks the concept FAILED with the reason (`error`, `refused`,
   `timeout`) and calls `settle(failed)`, which refunds the 2 credits. A late result is not saved.

The route sets `maxDuration = 90` (Vercel Hobby allows up to 300 s).

If the function dies mid-way, the receipt stays WAITING and the credits sweeper refunds it after
5 minutes. Reads treat a PENDING concept whose receipt is FAILED, or that is older than the stuck
timeout, as FAILED (`timeout`), so no card spins forever.

### Data
```prisma
model GenerationRun {
  id          String    @id @default(cuid())
  projectId   String
  runKey      String                      // from the browser, once per Generate click
  description String                      // cleaned text actually sent
  presetId    String?
  count       Int                         // 1-4
  createdBy   String                      // Clerk user id
  createdAt   DateTime  @default(now())
  project     Project   @relation(fields: [projectId], references: [id], onDelete: Cascade)
  concepts    Concept[]
  @@unique([projectId, runKey])
}

model Concept {
  id            String        @id @default(cuid())
  runId         String
  projectId     String
  slot          Int                       // 1-4
  status        ConceptStatus @default(PENDING)
  receiptId     String        @unique
  publicId      String?                   // set when READY
  width         Int?
  height        Int?
  failureReason String?                   // error | refused | timeout
  createdAt     DateTime      @default(now())
  finishedAt    DateTime?
  run           GenerationRun @relation(fields: [runId], references: [id], onDelete: Cascade)
  @@index([projectId, createdAt])
}
enum ConceptStatus { PENDING READY FAILED }
```
- The first concept request of a run creates the `GenerationRun`; others find it by `runKey`.
- A "Try again" on a failed card is a new request with a new `runKey`, charged again. The failed one
  was already refunded.
- A new run can be started at any time; earlier concepts stay listed under their run, newest first.

### UI on the project page
- One card per requested concept, with a loading state, filling in as each request returns.
- Failed cards show the reason and "Try again":
  - "The AI declined this request, try different wording" (refused);
  - "Took too long" (timeout);
  - "Something went wrong" (error).

  Each also says that the 2 credits were refunded.
- After a reload, PENDING cards are shown and the page refreshes every 3 s while any are pending.
- The balance in the header updates after each card settles.

## New env vars and fakes
- `CONCEPT_TIMEOUT_SECONDS` (optional, default 60).
- `ADMUSE_FAKE_PROVIDERS=1` switches Cloudinary generation (and later Anthropic) to a built-in fake for
  E2E runs. Startup fails if it is set when `VERCEL_ENV=production`.

## Success Criteria
Integration tests run against real Postgres with a fake Cloudinary client that can succeed, fail,
refuse, return 423 for a while, or hang. Test names quote the ID.
- **GE-1** (unit) The prompt builder trims, collapses spaces, turns commas and slashes into spaces,
  keeps only allowed characters, and rejects fewer than 3 or more than 300 characters.
- **GE-2** (unit) The transformation for slot n contains the cleaned prompt, slot n's variation and
  `seed_n`; the 4 slots give 4 different transformations; the same input always gives the same output.
- **GE-3** (integration) A successful concept:
  - becomes READY with a public id under `admuse/<workspaceId>/<projectId>/concepts/`;
  - its receipt is DONE;
  - the balance is down by exactly 2.
- **GE-4** (integration) Double click and retry:
  - two concurrent requests with the same `runKey` and slot make one concept and one charge;
  - repeating a finished request returns the same concept without generating again.
- **GE-5** (integration) In a 4-concept run where slot 2 fails, slot 2 is FAILED (`error`) and
  refunded, and the other 3 are READY and charged: the balance is down by exactly 6.
- **GE-6** (integration) Timeout: a concept that is still answering 423 or hanging at 60 s becomes
  FAILED (`timeout`) and is refunded; a result arriving afterwards is not saved or attached.
- **GE-7** (integration) A refusal from Cloudinary becomes FAILED (`refused`) and is refunded.
- **GE-8** (integration) A workspace with 3 credits asks for 4 concepts: exactly 1 runs and is
  charged; the others return `insufficient_credits` with no concept row and no charge.
- **GE-9** (integration) With the budget guard paused, every request returns `budget_paused` with no
  concept and no charge.
- **GE-10** (integration) A 5th concept while 4 are PENDING in the same workspace returns `busy` with
  no charge.
- **GE-11** (integration) A request for another workspace's project returns not found, with no concept
  and no charge; signed out it returns 401.
- **GE-12** (integration) A PENDING concept whose receipt was swept to FAILED, or that is older than the
  stuck timeout, is returned as FAILED (`timeout`).
- **GE-13** (integration) The handler never takes a transformation, price or workspace from the
  request body; extra fields are ignored.
- **GE-14** (unit) Presets: the 6 presets exist with non-empty texts that pass the prompt builder.
- **GE-15** (E2E, fake providers) Journey:
  1. On a project page, tap "Studio white" and pick 2 concepts; the cost shows 4.
  2. Generate: two loading cards appear and both fill in with images.
  3. The balance in the header is down by 4.
- **GE-16** (E2E, fake providers) A refused concept shows the refusal message, "refunded" and
  "Try again", and the balance is unchanged.
- **GE-17** (manual, real Cloudinary, ask first) One real concept on a test project: it returns within
  60 s and the product looks unchanged. This uses real Cloudinary quota, so it runs only with your OK.

## Boundaries (deltas)
- **Always:** one `reserve()` per concept with key `<runKey>:<slot>`; settle every reserved concept;
  build the transformation only in `lib/generation/transform.ts`.
- **Never:** start a concept with Server Actions in parallel (they run one at a time); let a model or the
  browser supply transformation text; run real generative calls in automated tests.
- **Ask first:** running GE-17 or any other real generation; changing the variation list or the
  timeout.

## Out of Scope (Deferred)
- "More like this" from a concept - out of V1 (IDEA.md).
- Choosing a different product angle or crop before generating - the original is used as uploaded.
- Live progress percentages - Cloudinary gives none; cards just show loading.
- Streaming results over one connection - one request per concept is simpler and is enough.

## Open Questions
None. Resolved 2026-12-17: the shadow spike runs at the start of the build with the user's OK (adopted
only if it looks right); the four slot moods are approved.
