# Task Plan: Admuvo V1 build (stage 5 of WORKFLOW.md)

## Goal
Build Admuvo V1 exactly as specified in `spec/` and `DESIGN.md`, test-first, so that every success
criterion (WS-, CR-, PR-, GE-, CE-, FI-) has a passing test (or a recorded manual check), and
`npm run build`, `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run test:int`, `npm run test:e2e`
all pass.

## Next Step
Merge projects (branch v1-projects) per the user's choice, then write the generation plan (Phase 4);
G0 spike spends real Cloudinary quota: ask first.

## Current Phase
Phase 3 (built and reviewed; awaiting merge)

## How this plan works
- This file is the **roadmap**: every module's tasks with the success criteria each one proves, in
  the approved build order. Each task is a TDD cycle (failing test -> code -> green -> commit).
- Each module also gets a **detailed step plan** in `docs/superpowers/plans/`, written just before
  that module is built, so it can use the real names and signatures of the code already written.
  The first one (workspaces) is written now. A detailed plan that matches this roadmap and its spec
  goes straight to building; anything that would change a spec comes back to the user first.
- **Stop-and-ask points** are marked **[ASK]**: they spend real money or quota, change an external
  service, or add something the specs didn't list.

## Phases

### Phase 0: Prerequisites (user actions)
- [x] U1 One Neon database in `.env.local` as `DATABASE_URL` (dev, tests in schema `test`, deploys)
- [x] U2 Put Clerk keys (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`) in `.env.local`
- [x] U3 Before Phase 3: `CLOUDINARY_URL`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`,
      `NEXT_PUBLIC_CLOUDINARY_API_KEY`
- [ ] U4 Before Phase 5: a Claude Console account and `ANTHROPIC_API_KEY` (or `ant auth login`
      locally), with a spend limit set in the Console
- [x] U5 Pick the execution method (subagent-driven)
- **Status:** complete

### Phase 1: workspaces (merged to master 2026-12-17; detailed plan: docs/superpowers/plans/2026-12-17-workspaces.md)
Note: built on branch `v1-workspaces`; all tasks reviewed; WS-10 E2E waits on the Dashboard creation limit.
- [x] W1 Tooling: deps, Vitest projects (unit / integration), Playwright, npm scripts; `lib/env.ts` - WS-11
- [x] W2 Prisma + Neon: `Workspace` model, `lib/db.ts`, test-DB reset helper, first migration
- [x] W3 Role mapping + policy `can()` - WS-5, WS-6
- [x] W4 `getAuthContext()`, `Unauthorized`, workspace upsert under concurrency, `scoped()` helper - WS-2, WS-3, WS-4, WS-7
- [x] W5 Design tokens + fonts, `proxy.ts`, ClerkProvider (appearance), sign-in/up, app layout header with OrganizationSwitcher, team page, minimal landing; build passes - WS-12
- [x] W6 **[ASK]** (dev instance: orgs enabled + limit 20 done; per-user creation limit 1 = user sets in Dashboard) Clerk instance settings: read + dry-run, then org creation limit 1 and membership limit 20 - WS-10 (config)
- [x] W7 E2E: `@clerk/testing` setup (**[ASK]** create 2 test users in the Clerk dev instance), journeys - WS-1, WS-8, WS-9, WS-10 (E2E)
- **Status:** complete

### Phase 2: credits (merged to master 2026-12-18; detailed plan: docs/superpowers/plans/2026-12-17-credits.md)
- [x] C1 Config (allowances, bonus, pause %, stuck minutes) + price table - CR-10, CR-17
- [x] C2 `CreditEntry` / `Receipt` models + append-only trigger migration - CR-16
- [x] C3 Pure ledger math: bucket balances, monthly-first split, rollover/expiry amounts, `resetsAt` - CR-9 (unit), CR-11 (unit part)
- [x] C4 `reserve()`: workspace row lock, key replay / `key_conflict`, rollover + welcome grant, insufficient check - CR-1, CR-2, CR-3, CR-7, CR-8, CR-9, CR-11, CR-13
- [x] C5 `settle()`, `sweepStuck()`, `app/api/cron/daily` + `vercel.json` cron - CR-4, CR-5, CR-6, CR-15
- [x] C6 Budget guard (Cloudinary usage, 5 min cache, 1 h stale, fail-open) - CR-12
- [x] C7 `getBalance()` / `getActivity()`, CreditPill in header, `/app/activity` page - CR-13, CR-14
- **Status:** complete

### Phase 3: projects (detailed plan: docs/superpowers/plans/2026-12-18-projects.md; branch v1-projects)
- [x] P1 Cloudinary server client + fake provider switch (`ADMUVO_FAKE_PROVIDERS`, refused when `VERCEL_ENV=production`)
- [x] P2 Upload rules (shared pure checks) + `Project` / `UploadCount` / `AssetCleanup` models - PR-4
- [x] P3 `createUploadSignature()` + daily upload limit - PR-1, PR-6, PR-13
- [x] P4 `createProject()` with Admin API re-check, replay-safe - PR-2, PR-3, PR-5, PR-12
- [x] P5 `getProject` / list / rename / delete + asset cleanup in the daily cron - PR-7, PR-8, PR-9, PR-10, PR-11
- [x] P6 Pages `/app`, `/app/new`, `/app/projects/[id]` shell + E2E - PR-14, PR-15
- **Status:** complete

### Phase 4: generation
- [ ] G0 **[ASK]** Spike (a few real generations): confirm generative AI works on the Cloudinary plan; try `background_removal -> dropshadow -> gen_background_replace`; record the result in findings.md
- [ ] G1 Presets, prompt cleaner, transformation builder - GE-1, GE-2, GE-14
- [ ] G2 Shared generative runner (423 polling, timeout, refusal mapping, save-as-asset), reused by chat-editing and finishing - GE-6, GE-7 (runner part)
- [ ] G3 `GenerationRun` / `Concept` models + `POST /api/projects/[projectId]/concepts` - GE-3, GE-4, GE-5, GE-8, GE-9, GE-10, GE-11, GE-13
- [ ] G4 Stale-pending read rule, describe step UI (presets, count picker, cost), concept cards + E2E - GE-12, GE-15, GE-16
- [ ] G5 **[ASK]** Manual real-Cloudinary check - GE-17
- **Status:** pending

### Phase 5: chat-editing
- [ ] E1 Command schema (zod) + `render.ts` (version state -> URL) - CE-1, CE-2
- [ ] E2 `Version` / `Message` / `MessageCount` models + `chooseConcept` - CE-3
- [ ] E3 `POST /api/projects/[projectId]/edits`: standard and headline commands, `clientKey` replay, parent checks, schema-only input - CE-4, CE-8, CE-12, CE-15
- [ ] E4 AI edits through reserve/runner/settle + confirm cards - CE-5, CE-6, CE-7
- [ ] E5 Claude parse (`claude-haiku-5-5`, structured output, 15 s timeout) + daily message cap + extra-command chips - CE-9, CE-10, CE-11
- [ ] E6 Next-step chips, approve / clear, message history - CE-13, CE-14, CE-16
- [ ] E7 Workspace UI: chat panel, quick controls, version timeline, branch picker, compare slider + E2E - CE-17
- [ ] E8 **[ASK]** Manual eval with real Claude (about $0.02) - CE-18
- **Status:** pending

### Phase 6: finishing
- [ ] F1 Headline layer (presets, positions, safe areas, scaling, escaping) - FI-5, FI-6
- [ ] F2 `Rendition` / `ResizeCount` models, rendition transform, renditions route, padded fallbacks - FI-1, FI-2, FI-3, FI-4, FI-7, FI-9
- [ ] F3 Download route - FI-8
- [ ] F4 Finish tab UI: size tabs, headline panel, preview frames with safe zones, download menu + E2E - FI-10, FI-11, FI-12
- [ ] F5 Landing page per DESIGN.md (Screens: Landing)
- [ ] F6 **[ASK]** Manual real-Cloudinary check - FI-13
- **Status:** pending

### Phase 7: Whole-app verification (hand-off to WORKFLOW stage 6)
- [ ] All commands green: build, tsc, lint, unit, integration, E2E
- [ ] Criteria checklist: every WS/CR/PR/GE/CE/FI ID found in a test name or a recorded manual result
- [ ] Next.js agent-feedback reporting pass (AGENTS.md), if candidates exist
- **Status:** pending

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| One roadmap + one detailed plan per module, written just in time | Six modules are independent subsystems; later plans can quote real signatures instead of guesses |
| Concepts, AI edits and renditions run in Route Handlers, not Server Actions | Next 16 dispatches Server Actions one at a time per client (bundled docs, guides/server-actions.md) |
| One shared generative runner (G2) | Concepts, AI edits and resizes all use 423 polling + timeout + save-as-asset |
| Integration tests run one file at a time in schema `test` of the single Neon database, truncated per file | User wants one database; a separate schema keeps tests from ever touching app data |

## Global constraint added during build
- **Raw SQL must name its schema.** On pooled Neon connections `current_schema()` is `public` even in
  tests; Prisma only qualifies *model* queries with `test`. Every `$queryRaw` / `$executeRaw` (in tests
  and in lib code such as the credits `FOR UPDATE` lock) must use a schema-qualified table name built
  from `DB_SCHEMA || 'public'`, never a bare table name. Found in workspaces Task 4 (2026-12-17).

## Deferred from workspaces (reviewed "can wait"; pick up in later phases)
- Credits plan: vitest coverage threshold 100% branches for lib/auth/policy.ts and lib/credits/; withAuth
  rethrow test with the first route handler; raw-SQL schema rule (above).
- E2E: WS-9 assert a Members sub-path URL before reload; WS-10 `toHaveCount(0)` is near-tautological
  (API check is the real one); `createdByAdmin` lists at most 100 orgs; broad member-button regex.
- `npm run test:e2e` does not migrate schema `e2e`: run `npm run db:migrate:deploy` after new migrations.
- Pin scaffold `typescript` / `@types/*` ranges; `engines.node`; tolerate missing `.env.local` in CI.
- `/app(.*)` matcher also matches `/apple...` (use `/app(/.*)?`); `text-white` -> on-ink token; 44 px
  header touch targets; `error.tsx` under `app/(app)/app`; personal team page hint when already in an org.
- Clerk `auth.protect()` returns 404 (not a redirect) to non-document requests such as a bare curl;
  browsers always get the 307. Use `-H 'Accept: text/html'` when testing with curl.

## Carry into projects / generation (from credits, 2026-12-17)
- Every route that settles a receipt passes `settle(id, outcome, reason, { expectedWorkspaceId: ctx.workspaceId })`;
  receipt ids only from server-side `reserve()` results, never from the client.
- Handle every `ReserveResult` (incl. `invalid_key`, `key_conflict`, `budget_paused`, `insufficient_credits`) with an
  exhaustive switch; idempotency keys come from the client (1..200 chars).
- Check `projectId` belongs to `ctx.workspaceId` before `reserve()` (no FK); activity page shows project names then.
- Make `CLOUDINARY_URL` required once uploads need it; give the daily cron's asset cleanup a batch cap / maxDuration.
- Later: lock-free fast path for the header balance (large orgs); mobile ActivityTable as stacked rows (stage 6
  polish); createdAt is stamped at tx start, so a row written mid-read can be skipped by an open cursor.
- Never commit `prisma/migrations/migration_lock.toml` line-ending churn.

## Carry into generation / chat-editing (from projects, 2026-12-18)
- Turn on **Strict Transformations** in the Cloudinary console before launch; all delivery URLs are now
  signed (`imageUrl(publicId, 'thumb'|'page')`), and generation/finishing URLs must be signed too.
- PR-7 second half: when `Version` exists, look up the approved version's public id for list thumbnails.
- Cron cleanup: skip a >2 h pending prefix if a `Project` now exists for it (tiny race).
- `e2e/global.setup.ts` imports `@neondatabase/serverless` (transitive only); add as devDependency (ask).
- Integration tests set `ADMUVO_FAKE_PROVIDERS` with `vi.hoisted` (a plain assignment runs too late).
- `.gitattributes` keeps migrations LF; `db:migrate:new` should work again (if the scratch schema
  still complains, resetting `migrations_dev` only is allowed).
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` / `_API_KEY` are optional; the server derives both from `CLOUDINARY_URL`.

## Errors Encountered
| Error | Resolution |
|-------|------------|
