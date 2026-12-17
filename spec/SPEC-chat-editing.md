# Spec: chat-editing - AdMuse V1

Status: approved (2026-12-17)
Module: `chat-editing` (see `spec/capability-map.md`). Depends on: `generation`, `credits`.
Inherits Tech Stack, Commands, Project Structure, Code Style, Testing Strategy and Boundaries from
`spec/SPEC-workspaces.md`; only deltas are listed here.

## Objective
The user picks a concept and refines it by chatting ("make the light warmer", "remove the cup",
"put it on a beach"), with quick controls and one-tap chips. Every applied edit becomes a saved
version in a tree. The user can compare any two versions, continue from an older one and mark one
"Approved". Claude only picks a command from a fixed list; our code turns it into the image change.
Teammates see the same chat and versions when they open or refresh the project.

## Rules (from IDEA.md)
| Setting | Value | Config (env, with this default) |
|---|---|---|
| Chat model | Claude Haiku 5.5 (`claude-haiku-5-5`) | `CHAT_MODEL` |
| Chat messages per user per day (UTC) | 200 | `CHAT_MESSAGES_PER_USER_PER_DAY` |
| Claude call timeout | 15 s | - |
| Paid edit timeout | 60 s (same runner as concepts) | `CONCEPT_TIMEOUT_SECONDS` |
| Message length | 1-500 characters | - |

| Command | Kind | Cost | Cloudinary (built by our code) |
|---|---|---|---|
| `background { prompt }` | AI | 2 | `e_gen_background_replace` |
| `remove_object { object }` | AI | 1 | `e_gen_remove` |
| `recolor { object, color }` | AI | 1 | `e_gen_recolor` |
| `adjust { brightness?, contrast?, warmth?, vibrance? }` (lighting and color, deltas -50..50) | standard | free | brightness / contrast / tint / vibrance effects |
| `filter { name }` (6 named looks, or `none`) | standard | free | fixed art effect per name |
| `sharpen { amount 0-100 }`, `vignette { amount 0-100 }` | standard | free | sharpen / vignette |
| `framing { zoom 1-2, flipHorizontal }` | standard | free | centered crop by zoom, horizontal flip |
| `headline { text, preset?, position? }` | headline | free | drawn by `finishing` |
| `suggest_headlines { options[3] }` | reply only | free | none |

Exact effect names and value ranges are fixed in `lib/chat-editing/render.ts` and checked against
Cloudinary's reference during the build.

## Module design

### Versions: a tree of saved states
A version is a complete description of an image, never a diff:
- `basePublicId`: the saved image it starts from (a concept, or the saved result of the last AI edit);
- `adjustments`: the standard-edit settings (absolute values, JSON) applied on top;
- `headline`: text, preset and position, or none (drawn by `finishing`).

`render.ts` turns a version into a delivery URL: base + adjustments (+ headline overlay once
`finishing` exists). The same version always renders the same URL.

- **Picking a concept** (`chooseConcept`) creates a root version: base = the concept's image, no
  adjustments, no headline. Picking another concept later starts another root; nothing is deleted.
- **Standard edit:** new version = parent's state with the change merged in. It's instant, with no
  generation and no charge.
- **AI edit:** the parent's rendered image (base + adjustments, without the headline) is generated on
  with the concept runner (423 polling, 60 s timeout). The result is saved as its own asset
  `admuse/<workspaceId>/<projectId>/versions/<versionId>`. The new version's base is that saved image,
  with adjustments reset and the headline carried over. **The next edit starts from that saved
  image.**
- **Headline edit:** new version with the headline set; the base and adjustments are unchanged.
- Versions are append-only. "Continue from here" makes any READY version the parent of the next edit;
  newer versions stay.
- **Approve:** any member (`project.edit`) can mark one READY version per project as approved. This
  sets `Project.approvedVersionId`; approving another version replaces it, and it can be cleared.

### One pipeline for every edit
`POST /api/projects/[projectId]/edits` (a Route Handler: AI edits take up to 60 s, and Server Actions
would block the page's other actions meanwhile). Body:
`{ clientKey, parentVersionId, text? | command? }`
- `clientKey` is made by the browser once per send.
- `text` comes from the chat box; `command` comes from a chip or quick control and is validated
  against the same schema.

Steps:
1. Auth; `getProject(ctx, projectId)`; the parent version must belong to this project and be READY.
2. **Replay:** if a message or edit with this `clientKey` exists for this project, return its stored
   result.
3. Save the user's message, with its author.
4. **Text only:** check and count the daily message cap (`message_limit` when over), then call Claude
   (below). The quick controls and chips skip this step and don't count toward the cap.
5. **Apply:**
   - standard and headline commands create the version straight away;
   - AI commands typed as text become a **confirm card** ("Replace background with 'beach at sunset'
     - 2 credits - Apply"), so a misread never charges by itself;
   - AI commands arriving as `command` (that tap, or a paid chip) run straight away:
     `reserve(ctx, { action, idempotencyKey: 'edit:<clientKey>', projectId })`, then a PENDING
     version, generate, save, READY + `settle(done)`; or FAILED + `settle(failed)` (refund).
6. Save the assistant's reply message: Claude's short reply, or the outcome. It links the new version
   and carries the next-step chips.

### Claude's part (`lib/chat-editing/parse.ts`)
- One Messages API call to `claude-haiku-5-5` with low effort and structured outputs: a JSON schema
  `{ reply, command | null, extraCommands[0-2] }` whose `command` is the fixed union above. The output
  is validated again with zod.
- **Input:** the user's text, the project description and a one-line summary of the current version
  (its base, adjustments, headline). Claude is not shown the image in V1.
- **One command per message:** `command` is applied (or confirmed); each of `extraCommands` becomes a
  one-tap chip.
- **No match** (`command: null`): the reply says what's possible; no version, no charge.
- **Refusal, API error, invalid output or timeout:** a plain reply ("I couldn't do that, try rewording
  or use the controls"); no version, no charge.
- Claude never produces transformation text, prices or ids. Its strings (prompt, object, color,
  headline) go through the same cleaner as concept prompts, and colors must be a CSS name or hex.

### Quick controls and chips
- **Quick controls** next to the image: brightness, contrast, warmth and vibrance sliders, 6 filter
  buttons, sharpen, vignette, zoom and flip. Each change sends a `command` and creates a version. A
  slider sends one command when released, not while dragging.
- **Next-step chips:** after each version, 3 chips from `lib/chat-editing/chips.ts`. They are chosen
  by rule from the version's history (for example "Warmer light", "Remove clutter", "Add headline"),
  not by Claude. A chip carries its command, so tapping it skips Claude. Paid chips show their cost.

### Compare and history
- A thumbnail timeline of the version tree for the current branch, plus a branch picker.
- A before/after slider between any two READY versions of the project.
- Failed AI versions stay out of the tree; their message shows "failed, refunded".

### Data
```prisma
model Version {
  id           String        @id @default(cuid())
  projectId    String
  parentId     String?
  conceptId    String?                    // set on roots
  kind         VersionKind
  basePublicId String
  adjustments  Json                       // standard-edit state, absolute values
  headline     Json?                      // { text, preset, position }
  command      Json?                      // the command that made it
  receiptId    String?       @unique      // AI edits only
  status       VersionStatus @default(READY)
  failureReason String?
  createdBy    String
  createdAt    DateTime      @default(now())
  project      Project       @relation(fields: [projectId], references: [id], onDelete: Cascade)
  @@index([projectId, createdAt])
}
enum VersionKind   { ROOT STANDARD AI HEADLINE }
enum VersionStatus { PENDING READY FAILED }

model Message {
  id        String      @id @default(cuid())
  projectId String
  role      MessageRole                    // USER | ASSISTANT
  authorId  String?                        // Clerk user id for USER messages
  text      String
  clientKey String?                        // USER messages; replay key
  command   Json?                          // applied, confirm-card or none
  chips     Json?                          // next-step and extra-command chips
  versionId String?
  createdAt DateTime    @default(now())
  project   Project     @relation(fields: [projectId], references: [id], onDelete: Cascade)
  @@unique([projectId, clientKey])
  @@index([projectId, createdAt])
}
enum MessageRole { USER ASSISTANT }

model MessageCount {                       // daily chat cap, like projects' UploadCount
  clerkUserId String
  day         DateTime @db.Date
  count       Int      @default(0)
  @@id([clerkUserId, day])
}
```
A PENDING AI version whose receipt was swept to FAILED, or that is older than the stuck timeout, reads
as FAILED (`timeout`), the same as concepts.

## New dependencies and env vars
- `@anthropic-ai/sdk`.
- `ANTHROPIC_API_KEY` (required on Vercel; locally `ant auth login` also works).
- `CHAT_MODEL` and `CHAT_MESSAGES_PER_USER_PER_DAY` (optional).
- `ADMUSE_FAKE_PROVIDERS=1` also fakes Claude.

## Success Criteria
Integration tests run against real Postgres with fake Claude and fake Cloudinary clients. Test names
quote the ID.
- **CE-1** (unit) The command schema accepts every command in the table with valid values and rejects
  unknown commands, out-of-range numbers, bad colors and over-long strings.
- **CE-2** (unit) `render.ts`: the same version state always gives the same URL. Every standard
  command maps to its effect, and none of them uses a generative effect.
- **CE-3** (integration) `chooseConcept` makes a READY root version from a READY concept only. Picking
  a second concept makes a second root and keeps the first.
- **CE-4** (integration) A standard edit (text or quick control):
  - makes a child version with the merged adjustments;
  - charges nothing;
  - doesn't call Cloudinary generation.
- **CE-5** (integration) An AI edit runs on the parent's rendered image. Its result is saved under
  `.../versions/<versionId>`. The next edit's base is that saved image and its adjustments are reset.
  The receipt is DONE and the balance is down by exactly the price.
- **CE-6** (integration) A failed, refused or timed-out AI edit leaves no READY version, is refunded
  once, and its message says so.
- **CE-7** (integration) An AI command typed as text creates a confirm card and **no** charge;
  confirming it charges once; confirming twice, or double-clicking, charges once
  (`edit:<clientKey>` replay).
- **CE-8** (integration) Replaying a `clientKey` returns the stored result without a second Claude
  call, version or charge.
- **CE-9** (integration) "Make it warmer and remove the cup": one `adjust` version is created and a
  `remove_object` chip is offered; no charge until the chip is tapped.
- **CE-10** (integration) Claude returning `null`, a refusal, invalid JSON, an error or a 15 s timeout
  gives a plain reply, with no version and no charge.
- **CE-11** (integration) Message cap:
  - the 201st text message in a UTC day returns `message_limit`, even under concurrent sends;
  - chips and quick controls still work and aren't counted.
- **CE-12** (integration) "Continue from here": an edit with an older parent makes a new branch, and
  the newer versions stay. A parent from another project, or one that is FAILED or PENDING, is
  rejected.
- **CE-13** (integration) Approve: any member can approve a READY version; approving another replaces
  it; clearing works; the project list shows it (PR-7). Other workspaces get not found.
- **CE-14** (integration) Messages are stored with their author, and any member of the workspace sees
  them in order.
- **CE-15** (integration) The body's `command` comes only from the schema: no transformation text,
  price or workspace is accepted from the browser or from Claude.
- **CE-16** (unit) Chips: 3 per version from the fixed list; paid chips carry their cost; every chip's
  command passes the schema.
- **CE-17** (E2E, fake providers) Journey:
  1. Pick a concept.
  2. Type "make it brighter": a new version appears and the balance is unchanged.
  3. Tap "Remove clutter": the balance drops by 1.
  4. Use the compare slider.
  5. "Continue from" the first version, and approve one.
- **CE-18** (manual eval, real Claude, ask first) 30 sample messages in `tests/eval/chat-commands.json`
  map to the expected command type at least 27 times out of 30. This costs about $0.02 and runs only
  with your OK.

## Boundaries (deltas)
- **Always:** validate Claude's output with zod before use; go through `reserve()` / `settle()` for
  every AI edit; save each AI edit's result as its own asset before marking it READY.
- **Never:** send Claude's strings into a transformation without the cleaner; charge for a command
  typed as text without the user's confirm tap; edit or delete a version or message.
- **Ask first:** running CE-18 or other real Claude calls; changing the chat model, the command list or
  the daily cap.

## Out of Scope (Deferred)
- Claude seeing the image (vision) - higher cost per message; text is enough for the fixed commands.
- Replace object (v1.1) and "Fix my photo" (v1.1).
- Live updates while a teammate edits - refresh shows changes (IDEA.md).
- Undo by deleting versions - the tree is append-only; "continue from here" covers undo.
- Several commands applied from one message - one per message, the rest become chips.

## Open Questions
None. Resolved 2026-12-17: paid edits typed in chat need a one-tap confirm card (paid chips apply at
once); the headline is stored on the version here and drawn by `finishing`.
