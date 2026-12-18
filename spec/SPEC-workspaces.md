# Spec: workspaces - Admuvo V1

Status: approved (2026-12-15)
Module: `workspaces` (see `spec/capability-map.md`). Depends on: nothing.
This spec also holds the **project-wide sections** (Tech Stack, Commands, Project Structure, Code Style,
Testing Strategy, Boundaries). Every other module spec inherits them and only lists deltas.

## Objective
Give every request a trusted answer to "who is this, which workspace are they acting in, and what may
they do there", so later modules (credits, projects, generation, chat-editing, finishing) never touch
data outside the active workspace.

- A visitor can sign up / sign in with Clerk. Signed-out users never reach app pages, API routes or
  Server Actions.
- Each user has a **personal workspace**. They can also create (max 1 on the free tier) or join
  **organizations** via email invite. The Clerk organization switcher picks the active workspace.
- Roles: personal workspace owner = `admin`; in an org, Clerk `org:admin` = `admin`, `org:member` =
  `member`.
- One policy module answers permission questions used by every later module.
- Prisma + Neon Postgres is set up, with the `Workspace` table as the first model.

## Tech Stack (project-wide)
- Next.js 16.5.1 (App Router, `cacheComponents: true`, `proxy.ts`), React 19.3.1, TypeScript 5,
  Tailwind CSS 4.3.3 - already installed.
- Node.js 26 (installed: v26.13.1).
- Added in this module: `@clerk/nextjs`, `prisma` + `@prisma/client` with the Neon driver adapter
  (`@prisma/adapter-neon`), `zod` (input and env validation), `server-only`.
- Added later by their modules: `cloudinary` + `next-cloudinary` (projects), `@anthropic-ai/sdk`
  (chat-editing).
- Test tooling: `vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`,
  `@testing-library/dom`, `vite-tsconfig-paths`, `@types/node@24` (per the bundled Next Vitest guide),
  `@playwright/test`, `@clerk/testing`.
- Exact versions are pinned at install time (latest stable); before using Prisma or Clerk APIs, read
  their current docs because both change between majors.

## Commands (project-wide)
```
Dev:              npm run dev
Build:            npm run build
Lint:             npm run lint
Typecheck:        npx tsc --noEmit
Unit tests:       npm test                  (vitest run --project unit)
Integration:      npm run test:int          (vitest run --project integration; uses the `test` schema of DATABASE_URL)
All vitest:       npm run test:all
E2E:              npm run test:e2e          (playwright test)
DB migrate new:   npm run db:migrate:new -- <name>   (prisma migrate dev, run ONLY in scratch schema `migrations_dev`; any drift/reset prompt can only affect that schema)
DB migrate all:   npm run db:migrate:deploy         (prisma migrate deploy for `public`, `test` and `e2e` in turn; never resets)
DB migrate test:  npm run db:test:migrate           (deploy into the `test` schema only)
Prisma client:    npx prisma generate
```
Migrations connect over Neon's direct (non-pooled) host; the app uses the pooled URL.

## Project Structure (project-wide)
```
app/
  (marketing)/page.tsx          -> public landing page
  sign-in/[[...sign-in]]/       -> Clerk <SignIn/> (inside <Suspense>)
  sign-up/[[...sign-up]]/       -> Clerk <SignUp/> (inside <Suspense>)
  (app)/app/                    -> signed-in app (layout has header + OrganizationSwitcher)
  (app)/app/team/               -> Clerk <OrganizationProfile/> (members, invites)
  api/                          -> Route Handlers (later modules)
lib/
  env.ts                        -> zod-validated env vars (server-only)
  db.ts                         -> Prisma client singleton (Neon adapter)
  auth/context.ts               -> getAuthContext(): the Data Access Layer entry point
  auth/policy.ts                -> pure permission rules (can(...))
  <module>/                     -> one folder per later module (credits/, projects/, ...)
prisma/schema.prisma, prisma/migrations/
proxy.ts                        -> clerkMiddleware(): protects /app(.*) with auth.protect() (redirect before render) + matcher
tests/unit/                     -> pure logic, no network, no DB
tests/integration/              -> real Postgres (`test` schema of the one Neon database), Clerk/Cloudinary/Anthropic faked
e2e/                            -> Playwright journeys
spec/                           -> capability map + module specs
```

## Code Style (project-wide)
- TypeScript strict. `camelCase` functions/variables, `PascalCase` types/components, kebab-case files.
- Every Server Action and Route Handler starts with `getAuthContext()` and validates input with zod.
  Never trust a `workspaceId` from the client; it always comes from the auth context.
- Every Prisma query on workspace data filters by `ctx.workspaceId`.
- Pure logic (policy, credit math, command mapping) lives in plain functions with no I/O so it can
  be unit tested.
- Components that read auth/session data sit inside `<Suspense>` (required by `cacheComponents`).

```ts
// lib/projects/actions.ts (illustrative pattern every module follows)
'use server'
import { z } from 'zod'
import { getAuthContext } from '@/lib/auth/context'
import { can } from '@/lib/auth/policy'
import { db } from '@/lib/db'

const input = z.object({ projectId: z.string().cuid() })

export async function deleteProject(raw: unknown) {
  const ctx = await getAuthContext()                  // throws Unauthorized if signed out
  const { projectId } = input.parse(raw)
  const project = await db.project.findFirst({
    where: { id: projectId, workspaceId: ctx.workspaceId },
  })
  if (!project) return { ok: false, error: 'not_found' } as const
  if (!can(ctx, 'project.delete', { createdBy: project.createdBy })) {
    return { ok: false, error: 'forbidden' } as const
  }
  await db.project.delete({ where: { id: project.id } })
  return { ok: true } as const
}
```

## Testing Strategy (project-wide)
- **Unit (Vitest, `tests/unit`)**: pure functions. Policy, env validation, role mapping; later credit
  math, command -> transformation mapping, headline/resize URL building.
- **Integration (Vitest, `tests/integration`)**: Server Actions / Route Handlers / DAL against a real
  Postgres: the same Neon database as the app, but a separate `test` schema that is reset between test
  files; app tables (default `public` schema) are never touched by tests. Clerk `auth()`
  is mocked to return chosen `userId`/`orgId`/`orgRole`; Cloudinary and Anthropic are faked. Real
  Postgres is required so concurrency and unique-constraint behaviour is tested for real.
- **E2E (Playwright, `e2e/`)**: core journeys in a real browser against `npm run build && npm start`,
  signed in with `@clerk/testing` test users. External AI calls hit the real services only in one
  tagged smoke test (`@smoke`), run manually.
- **Coverage**: `lib/auth/policy.ts` and (later) `lib/credits/` at 100% of branches; elsewhere every
  success criterion has at least one test. Each criterion ID below is quoted in its test name.
- Async Server Components are tested through E2E (Vitest does not support them).

## Boundaries (project-wide)
- **Always:** run `npm test`, `npm run test:int`, `npx tsc --noEmit` and `npm run lint` before every
  commit; scope every query by `ctx.workspaceId`; validate inputs with zod; read the bundled Next 16
  docs (`node_modules/next/dist/docs/`) before using a Next API; commit `AGENTS.md` changes made by
  `next dev`.
- **Ask first:** adding a dependency not listed in this spec; Prisma schema changes beyond the module
  spec; changing Clerk instance settings; anything that sends data to a new external service;
  deploying.
- **Never:** read, print or commit `.env*` values or keys; let a model or the client supply a
  `workspaceId`, transformation string or price; delete or skip a failing test without approval;
  edit `node_modules/`; run `prisma migrate dev`/`reset` (or `db push --force-reset`) against any schema except the scratch `migrations_dev` (so never against `public`, `test` or `e2e`);
  accept a Prisma reset prompt.

## Module design
### Data
```prisma
model Workspace {
  id          String        @id @default(cuid())
  kind        WorkspaceKind
  clerkUserId String?       @unique   // set for PERSONAL
  clerkOrgId  String?       @unique   // set for ORG
  createdAt   DateTime      @default(now())
}
enum WorkspaceKind { PERSONAL ORG }
```
Users and orgs live only in Clerk (no webhook sync in V1). A `Workspace` row is created on first use
with an upsert on the unique Clerk id, so concurrent first requests create exactly one row.

### getAuthContext()
`lib/auth/context.ts`, `server-only`. Reads Clerk `auth()`:
- signed out -> throws `Unauthorized` (Route Handlers map it to 401; pages use `auth.protect()`).
- `orgId` set -> ORG workspace for that org; role from `orgRole`.
- no `orgId` -> PERSONAL workspace for `userId`; role `admin`.
Returns `{ userId, workspaceId, workspaceKind, role }`.

### Policy
`lib/auth/policy.ts`: `can(ctx, action, resource?)`, pure. V1 actions:
| Action | admin | member |
|---|---|---|
| `project.create`, `project.view`, `project.edit` (chat, headline, resize, download, approve) | yes | yes |
| `project.delete` | any project | only `createdBy === ctx.userId` |
| `team.manage` (invite / remove / change role) | yes | no |
| `credits.viewLog` | yes | yes |

### 1-org rule
Enforced by Clerk's per-user organization creation limit set to 1 (instance setting, changed only
after the user approves; read and dry-run with the Clerk tools first). The app only offers
org creation through Clerk components, so there is no second path around the limit.

## Success Criteria
Each is checked by the named test level; test names quote the ID.
- **WS-1** (E2E) A signed-out visitor opening `/app` or `/app/team` is redirected to `/sign-in`; after
  signing in they land back on `/app`.
- **WS-2** (integration) A signed-out call to any Server Action or Route Handler under `app/api/`
  that uses `getAuthContext()` gets `Unauthorized`/401 and performs no database write.
- **WS-3** (integration) The first `getAuthContext()` for a new user creates exactly one PERSONAL
  workspace; 10 concurrent first calls still leave exactly one row.
- **WS-4** (integration) With an active org, `getAuthContext()` returns that org's ORG workspace
  (created once, also under concurrency); switching back to personal returns the personal workspace.
- **WS-5** (unit) Role mapping: personal -> `admin`; `org:admin` -> `admin`; `org:member` -> `member`;
  any other/missing org role -> `member` (least privilege).
- **WS-6** (unit) `can()` returns exactly the policy table above for every action x role, including
  member deleting own vs someone else's project.
- **WS-7** (integration) A record belonging to workspace A is never returned to a context in
  workspace B: the shared scoped-lookup helper returns `not_found` (tested with Workspace-scoped
  fixture rows; later modules repeat this for their own models).
- **WS-8** (E2E) The signed-in header shows the organization switcher with "Personal" plus the user's
  orgs; choosing an org changes the active workspace name shown in the header.
- **WS-9** (E2E) An admin can open `/app/team` and send an email invite; a member opening
  `/app/team` sees the member list but no invite / remove controls.
- **WS-10** (config + E2E) Clerk instance config shows an org creation limit of 1 per user and a
  membership limit of 20; a user
  who already created one org is refused when trying to create a second.
- **WS-11** (unit) `lib/env.ts` throws at startup with a message naming each missing required env var
  (names only, never values).
- **WS-12** (build) `npm run build` succeeds with `cacheComponents: true` (all auth reads inside
  `<Suspense>` or next to `loading.tsx`), and `npx tsc --noEmit` and `npm run lint` pass.

## Out of Scope (Deferred)
- Clerk webhook user/org sync - not needed while Clerk is the source of truth.
- Cleaning up data when an org is deleted in Clerk - rare in V1; data simply becomes unreachable.
- Custom roles/permissions, verified domains, enterprise SSO - beyond small-team needs.
- Paid plans and per-plan org limits - billing is out of V1.

## Open Questions
1. ~~Vercel plan~~ Resolved: **Hobby** (cron at most once a day). The stuck-receipt cleanup is a daily
   cron plus a sweep whenever a workspace's credits are read (see credits spec).
2. ~~Clerk free plan~~ Checked (clerk.com/pricing + Organizations docs, 2026-12-15): Organizations are
   free on all plans - Admin & Member roles, invitations, up to 20 members per org, 100 monthly
   retained orgs per app in production (50 in development). The per-user org creation limit (default
   100) is configurable, with no plan restriction stated, so we set it to 1. The membership limit
   defaults to **5** per org and can be raised to at most 20 without the paid add-on.
   **Decided:** team size limit 20 (Clerk membership limit setting, changed after user approval).
3. ~~Second Neon branch for tests~~ Resolved 2026-12-17: the user uses one Neon database (`DATABASE_URL`)
   for development, tests and deploys. Tests run in a separate `test` schema of that database, so they
   never touch app data. No `DATABASE_URL_TEST`.
4. Run `prisma migrate deploy` during the Vercel build? Decide at ship.
