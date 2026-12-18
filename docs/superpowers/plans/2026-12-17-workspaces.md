# workspaces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every request gets a trusted `{ userId, workspaceId, workspaceKind, role }`, signed-out users
never reach app pages or APIs, and a single policy function answers permission questions for every
later module.

**Architecture:** Clerk owns identity and organizations. `proxy.ts` runs a bare `clerkMiddleware()`;
protection happens per resource (`auth.protect()` in the app layout, `getAuthContext()` in every
action and route). Postgres (Neon, via Prisma's Neon adapter) stores only a `Workspace` row per
personal user or org, created on first use. Pure functions (role mapping, policy, env parsing) are
unit tested; the DAL is integration tested against a real Neon test branch with Clerk's `auth()` mocked.

**Tech Stack:** Next.js 16.5.1 (App Router, `cacheComponents`), React 19.3.1, Tailwind 4.3.3,
`@clerk/nextjs`, Prisma + `@prisma/adapter-neon`, zod, Vitest, Playwright + `@clerk/testing`,
`lucide-react`.

**Spec:** `spec/SPEC-workspaces.md` (project-wide sections apply to every task); look: `DESIGN.md`.

## Global Constraints
- Read the relevant guide in `node_modules/next/dist/docs/` before using a Next API; Prisma and Clerk
  APIs from their current docs (both change between majors). Pin exact latest-stable versions.
- Never read, print or commit `.env*` values. Tests and code refer to env var **names** only.
- Every Server Action / Route Handler starts with `getAuthContext()` and zod-validates input; never
  accept a `workspaceId` from the client.
- Every test name quotes its criterion ID, e.g. `it('WS-6 member may delete only own project', ...)`.
- Before each commit: `npm test`, `npm run test:int`, `npx tsc --noEmit`, `npm run lint` pass.
- Commit `AGENTS.md` if `next dev` rewrote it.
- Kebab-case file names; `camelCase` functions; `PascalCase` types and components.

## Review Focus
1. **Concurrent first sign-in** (two tabs, double load): `prisma.upsert` can still raise `P2002` under
   a race. It must resolve to the one existing row, never a 500 (test in Task 4, 10 concurrent calls).
2. **Org role strings other than `org:admin` / `org:member`** (custom role added later in Clerk): least
   privilege, `member` (Task 3).
3. **User switches org in another tab:** each request re-reads `auth()`, so there is no cached
   workspace. Any per-request memoization must use React `cache()` only, never module scope (Task 4
   test: two calls with different mocked `orgId` give different workspaces).
4. **Env var present but empty string** (`CLERK_SECRET_KEY=""`): treated as missing and named in the
   error (Task 1).
5. **Signed-out request to a Route Handler**: 401 JSON `{ error: 'unauthorized' }`, never a redirect
   HTML page (Task 4 `withAuth` route wrapper test).

---

### Task 1: Tooling and env validation

**Files:**
- Modify: `package.json` (deps, scripts), `tsconfig.json` (no change expected; `@/*` alias exists)
- Create: `vitest.config.mts`, `playwright.config.ts`, `lib/env.ts`, `tests/unit/env.test.ts`,
  `tests/setup/integration.ts` (placeholder, filled in Task 2), `.gitignore` additions
  (`/playwright-report`, `/test-results`, `/e2e/.auth`)

**Interfaces:**
- Produces: `parseEnv(source: Record<string, string | undefined>): Env` (pure, throws
  `EnvError` whose message lists missing names), and `env` (the parsed `process.env`, `server-only`).
  `Env` required keys in this module: `DATABASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`,
  `CLERK_SECRET_KEY`. `DATABASE_URL_TEST` is read only by test setup. Later modules extend the
  schema.

- [ ] **Step 1: Install dependencies** (the versions the spec lists; latest stable, exact pins)

```bash
npm i @clerk/nextjs @prisma/client @prisma/adapter-neon zod server-only lucide-react
npm i -D prisma vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom vite-tsconfig-paths @types/node@24 @playwright/test @clerk/testing
npx playwright install chromium
```

Test setup loads `.env.local` with Node's built-in `process.loadEnvFile('.env.local')` (no extra
dependency), and never prints values.

- [ ] **Step 2: Add scripts to `package.json`**

`"test": "vitest run --project unit"`, `"test:int": "vitest run --project integration"`,
`"test:all": "vitest run"`, `"test:e2e": "playwright test"`,
`"db:test:migrate": "<prisma migrate deploy against DATABASE_URL_TEST>"` (implemented in Task 2 as
`node scripts/migrate-test.mjs`, which sets `DATABASE_URL` from `DATABASE_URL_TEST` in the child
process env only).

- [ ] **Step 3: Write `vitest.config.mts`** following `node_modules/next/dist/docs/app/guides/testing/vitest.md`:
two projects. `unit`: `tests/unit/**/*.test.ts(x)`, environment `node` (jsdom for `*.test.tsx`).
`integration`: `tests/integration/**/*.test.ts`, environment `node`, `setupFiles:
['tests/setup/integration.ts']`, `fileParallelism: false`, `testTimeout: 30000`.

- [ ] **Step 4: Write the failing test `tests/unit/env.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { parseEnv, EnvError } from '@/lib/env-schema'

describe('env', () => {
  it('WS-11 names every missing required var, never values', () => {
    const fn = () => parseEnv({ DATABASE_URL: 'postgres://secret-value', CLERK_SECRET_KEY: '' })
    expect(fn).toThrow(EnvError)
    try { fn() } catch (e) {
      const msg = (e as Error).message
      expect(msg).toContain('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY')
      expect(msg).toContain('CLERK_SECRET_KEY')          // empty string counts as missing
      expect(msg).not.toContain('DATABASE_URL')          // present, so not listed
      expect(msg).not.toContain('secret-value')
    }
  })
  it('WS-11 returns typed values when all are present', () => {
    const env = parseEnv({ DATABASE_URL: 'x', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk', CLERK_SECRET_KEY: 'sk' })
    expect(env.CLERK_SECRET_KEY).toBe('sk')
  })
})
```

Split: `lib/env-schema.ts` (pure `parseEnv`, `EnvError`, testable) and `lib/env.ts`
(`import 'server-only'; export const env = parseEnv(process.env)`).

- [ ] **Step 5: Run** `npm test` - Expected: FAIL (module not found).
- [ ] **Step 6: Implement `parseEnv`** with a zod object where each required key is
  `z.string().min(1)`; on failure, collect the issue paths and throw
  `new EnvError('Missing or empty env vars: ' + names.join(', '))`.
- [ ] **Step 7: Run** `npm test` - Expected: 2 passed. Also `npx tsc --noEmit` and `npm run lint`.
- [ ] **Step 8: Commit** (include `AGENTS.md`, `IDEA.md`, `WORKFLOW.md`, `DESIGN.md`, `spec/`,
  `task_plan.md`, `findings.md`, `progress.md`, `docs/` in this first commit, so the planning
  artifacts are versioned):
  `git commit -m "chore: test tooling and env validation (WS-11)"`

---

### Task 2: Prisma + Neon and the Workspace model

**Files:**
- Create: `prisma/schema.prisma` (+ Prisma config file if the current Prisma major requires one),
  `lib/db.ts`, `lib/db-url.ts`, `scripts/migrate-test.mjs`, `tests/setup/integration.ts`,
  `tests/setup/db.ts`, `tests/unit/db-url.test.ts`, `tests/integration/db.test.ts`
- Migration: `prisma/migrations/<ts>_workspace/`

**Database decision (user, 2026-12-17):** one Neon database, `DATABASE_URL`, for development, tests
and deploys. There is **no** `DATABASE_URL_TEST`. Integration tests use a separate Postgres schema
named `test` inside that database; app data lives in the default `public` schema and tests must never
touch it.

**Interfaces:**
- Produces:
  - `withSchema(url: string, schema: string): string` in `lib/db-url.ts` (pure): returns the URL
    with the schema selected (the way the installed Prisma + Neon adapter version selects a schema;
    check its docs, e.g. a `schema` URL parameter or the adapter's schema option). Throws if
    `schema` is empty.
  - `db` (Prisma client singleton using `@prisma/adapter-neon`, `server-only`): uses
    `process.env.DATABASE_URL` as-is in the app; when `process.env.DB_SCHEMA` is set (tests only),
    it targets that schema.
  - `resetDb(): Promise<void>` in `tests/setup/db.ts`: TRUNCATE every table **in schema `test`**
    except `_prisma_migrations`, `RESTART IDENTITY CASCADE`. It refuses to run unless the client's
    schema is `test`.
  - Model `Workspace` exactly as in the spec (`id`, `kind`, `clerkUserId @unique`,
    `clerkOrgId @unique`, `createdAt`), enum `WorkspaceKind { PERSONAL ORG }`.

- [ ] **Step 1: Prerequisite check** - presence only, never values:
  `node -e "process.loadEnvFile('.env.local'); console.log(process.env.DATABASE_URL?'set':'missing')"`.
- [ ] **Step 2: Write the failing unit test `tests/unit/db-url.test.ts`**: `withSchema` selects
  schema `test` and keeps every other part of the URL; it throws on an empty schema name.
- [ ] **Step 3: Write `prisma/schema.prisma`** with the Neon driver adapter per current Prisma docs,
  plus the `Workspace` model. Run `npx prisma migrate dev --name workspace` (creates the migration and
  applies it to `public`). `scripts/migrate-test.mjs` runs `prisma migrate deploy` with
  `DATABASE_URL` rewritten by `withSchema(url, 'test')` in the **child process env only**;
  `npm run db:test:migrate` applies the same migrations to schema `test`.
- [ ] **Step 4: `tests/setup/integration.ts`** loads `.env.local` with `process.loadEnvFile`, sets
  `process.env.DB_SCHEMA = 'test'` **before** importing `@/lib/db`, and calls `resetDb()` in
  `beforeAll` of every file.
- [ ] **Step 5: Write the failing integration test `tests/integration/db.test.ts`**

```ts
it('WS-3 workspace table enforces one row per Clerk user', async () => {
  await db.workspace.create({ data: { kind: 'PERSONAL', clerkUserId: 'user_a' } })
  await expect(db.workspace.create({ data: { kind: 'PERSONAL', clerkUserId: 'user_a' } }))
    .rejects.toMatchObject({ code: 'P2002' })
})
it('integration tests run in schema test, never public', async () => {
  const [{ schema }] = await db.$queryRaw<{ schema: string }[]>`select current_schema() as schema`
  expect(schema).toBe('test')
})
```

- [ ] **Step 6: Run** `npm test` and `npm run test:int` - FAIL before `lib/db.ts` exists, PASS after
  implementing the singleton (global cache in dev to survive HMR).
- [ ] **Step 7: Commit** `feat(workspaces): prisma + neon with Workspace model`

---

### Task 3: Role mapping and policy

**Files:**
- Create: `lib/auth/types.ts`, `lib/auth/policy.ts`, `tests/unit/policy.test.ts`

**Interfaces:**
- Produces:
  - `type Role = 'admin' | 'member'`; `type WorkspaceKind = 'PERSONAL' | 'ORG'`;
    `type AuthContext = { userId: string; workspaceId: string; workspaceKind: WorkspaceKind; role: Role }`
  - `mapRole(input: { orgId: string | null | undefined; orgRole: string | null | undefined }): Role`
  - `type Action = 'project.create' | 'project.view' | 'project.edit' | 'project.delete' | 'team.manage' | 'credits.viewLog'`
  - `can(ctx: Pick<AuthContext, 'userId' | 'role'>, action: Action, resource?: { createdBy?: string }): boolean`

- [ ] **Step 1: Write failing tests** (table-driven, every action x role, 100% branches):

```ts
it.each([
  [{ orgId: null, orgRole: null }, 'admin'],
  [{ orgId: 'org_1', orgRole: 'org:admin' }, 'admin'],
  [{ orgId: 'org_1', orgRole: 'org:member' }, 'member'],
  [{ orgId: 'org_1', orgRole: 'org:billing_manager' }, 'member'],
  [{ orgId: 'org_1', orgRole: undefined }, 'member'],
])('WS-5 mapRole(%o) -> %s', (input, role) => expect(mapRole(input)).toBe(role))

const admin = { userId: 'u1', role: 'admin' as const }
const member = { userId: 'u2', role: 'member' as const }
it('WS-6 project.create/view/edit allowed for both roles', ...)        // 6 assertions true
it('WS-6 admin deletes any project', () => expect(can(admin, 'project.delete', { createdBy: 'u9' })).toBe(true))
it('WS-6 member deletes own only', () => {
  expect(can(member, 'project.delete', { createdBy: 'u2' })).toBe(true)
  expect(can(member, 'project.delete', { createdBy: 'u9' })).toBe(false)
  expect(can(member, 'project.delete')).toBe(false)                   // no resource -> deny
})
it('WS-6 team.manage admin only; credits.viewLog both', ...)
```

- [ ] **Step 2: Run** `npm test` - FAIL. **Step 3:** implement as a `switch` on `action` with
  exhaustive `never` check. **Step 4:** `npm test -- --coverage` shows 100% branches for
  `lib/auth/policy.ts`. **Step 5: Commit** `feat(workspaces): role mapping and policy (WS-5, WS-6)`

---

### Task 4: getAuthContext, workspace resolution, scoped helper

**Files:**
- Create: `lib/auth/errors.ts`, `lib/auth/context.ts`, `lib/auth/scoped.ts`,
  `lib/http/with-auth.ts`, `tests/integration/auth-context.test.ts`,
  `tests/integration/with-auth.test.ts`

**Interfaces:**
- Consumes: `db` (Task 2), `mapRole`, `AuthContext` (Task 3).
- Produces:
  - `class Unauthorized extends Error`
  - `getAuthContext(): Promise<AuthContext>`: `server-only`, wrapped in React `cache()`; reads Clerk
    `auth()` from `@clerk/nextjs/server`; signed out -> throw `Unauthorized`; resolves the workspace
    with `ensureWorkspace()`.
  - `ensureWorkspace(key: { kind: 'PERSONAL'; clerkUserId: string } | { kind: 'ORG'; clerkOrgId: string }): Promise<{ id: string; kind: WorkspaceKind }>`:
    `upsert` on the unique Clerk id; on `P2002`, `findUniqueOrThrow` and return that row.
  - `scoped<T extends { workspaceId: string }>(ctx: AuthContext, row: T | null): T | null`: returns
    `null` when the row belongs to another workspace (`not_found` for callers).
  - `withAuth(handler: (req: Request, ctx: AuthContext, params: unknown) => Promise<Response>)`:
    Route Handler wrapper mapping `Unauthorized` to `Response.json({ error: 'unauthorized' }, { status: 401 })`.

- [ ] **Step 1: Write failing tests.** Mock Clerk: `vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))`;
  set `auth.mockResolvedValue({ userId, orgId, orgRole })` per test. Clear React `cache` by calling
  the uncached inner function (export it as `resolveAuthContext` for tests).

```ts
it('WS-2 signed out throws Unauthorized and writes nothing', async () => {
  auth.mockResolvedValue({ userId: null })
  await expect(resolveAuthContext()).rejects.toBeInstanceOf(Unauthorized)
  expect(await db.workspace.count()).toBe(0)
})
it('WS-2 withAuth returns 401 JSON when signed out', async () => {
  const res = await withAuth(async () => new Response('ok'))(new Request('http://x'), {} as never)
  expect(res.status).toBe(401); expect(await res.json()).toEqual({ error: 'unauthorized' })
})
it('WS-3 10 concurrent first calls create exactly one PERSONAL workspace', async () => {
  auth.mockResolvedValue({ userId: 'user_new', orgId: null })
  const results = await Promise.all(Array.from({ length: 10 }, () => resolveAuthContext()))
  expect(new Set(results.map(r => r.workspaceId)).size).toBe(1)
  expect(await db.workspace.count({ where: { clerkUserId: 'user_new' } })).toBe(1)
  expect(results[0]).toMatchObject({ workspaceKind: 'PERSONAL', role: 'admin' })
})
it('WS-4 active org resolves the ORG workspace once, also concurrently; personal after switching back', ...)
it('WS-4 org:member gets role member', ...)
it('WS-7 scoped() hides rows from another workspace', async () => {
  // two workspaces A, B via ensureWorkspace; fixture row { id: 'r1', workspaceId: A.id }
  expect(scoped(ctxB, { id: 'r1', workspaceId: A.id })).toBeNull()
  expect(scoped(ctxA, { id: 'r1', workspaceId: A.id })).toEqual({ id: 'r1', workspaceId: A.id })
})
```

- [ ] **Step 2: Run** `npm run test:int` - FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(workspaces): auth context, workspace resolution, scoped helper (WS-2, WS-3, WS-4, WS-7)`

---

### Task 5: App shell, Clerk UI and design tokens

Read first: bundled docs `app/api-reference/file-conventions/proxy.md`, `.../loading.md`,
`app/api-reference/components/font.md`, the Clerk Next.js quickstart (current), and the
`clerk-nextjs-patterns` skill.

**Files:**
- Create: `proxy.ts`, `app/sign-in/[[...sign-in]]/page.tsx`, `app/sign-up/[[...sign-up]]/page.tsx`,
  `app/(app)/app/layout.tsx`, `app/(app)/app/page.tsx` (placeholder "Projects" heading + empty
  state), `app/(app)/app/loading.tsx`, `app/(app)/app/team/page.tsx`, `components/app-header.tsx`,
  `components/ui/button.tsx`, `lib/clerk-appearance.ts`
- Move/modify: `app/page.tsx` -> `app/(marketing)/page.tsx` (minimal: header, hero headline,
  "Start free" accent button to `/sign-up`; full landing is task F5), `app/layout.tsx` (fonts,
  ClerkProvider, metadata "Admuvo"), `app/globals.css` (tokens)

**Interfaces:**
- Consumes: `can` (Task 3), `getAuthContext` (Task 4).
- Produces: `Button` component (`variant: 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'`,
  `size: 'md' | 'lg'`, standard button props) and the token classes from DESIGN.md
  (`bg-bg`, `bg-surface`, `bg-stage`, `border-border`, `text-ink`, `text-muted`, `text-subtle`,
  `bg-accent`, `text-accent-ink`, `bg-accent-soft`, `text-credit`, `text-success`, `text-danger`;
  `font-display` = Outfit, `font-sans` = Inter). Later UI uses only these.

- [ ] **Step 1: Tokens.** Replace `app/globals.css` with `@import "tailwindcss";` and an `@theme`
  block containing every color token from DESIGN.md (exact hexes), radius tokens (8/12/16), the one
  shadow, and `--font-sans` / `--font-display` bound to the `next/font` variables. Remove the
  scaffold's dark-mode block (light only in V1).
- [ ] **Step 2: Fonts + provider.** `app/layout.tsx`: `Inter` (400, 500, 600) and `Outfit` (600,
  700) from `next/font/google` with `variable`s; wrap `<body>` in `<ClerkProvider appearance={clerkAppearance}>`
  (`colorPrimary` `#18181B`, `colorText` `#18181B`, `colorTextSecondary` `#52525B`,
  `colorBackground` `#FFFFFF`, `borderRadius` `8px`, `fontFamily` Inter).
- [ ] **Step 3: `proxy.ts`**: `export default clerkMiddleware()` with Clerk's recommended matcher
  (skip `_next` and static files, always run for `/(api|trpc)(.*)`).
- [ ] **Step 4: Protected layout** `app/(app)/app/layout.tsx`: inside `<Suspense fallback={<HeaderSkeleton/>}>`,
  an async component calls `await auth.protect()` (redirects signed-out users to `/sign-in` with a
  return URL) and renders `AppHeader`: wordmark (Outfit 700), `<OrganizationSwitcher hidePersonal={false}
  afterSelectOrganizationUrl="/app" afterSelectPersonalUrl="/app" />`, a credit placeholder slot (filled in
  task C7), "New project" button (link to `/app/new`, which 404s until task P6), `<UserButton />`.
  The active workspace name is visible through the switcher (WS-8).
- [ ] **Step 5: Team page** `app/(app)/app/team/page.tsx`: inside `<Suspense>`, if
  `ctx.workspaceKind === 'PERSONAL'` show "Create a team" with Clerk `<CreateOrganization />`
  (bound by the Clerk limit of 1); else render `<OrganizationProfile />`. Clerk hides invite / remove
  controls for members (WS-9 is verified in E2E).
- [ ] **Step 6: Sign-in/up pages** center Clerk `<SignIn />` / `<SignUp />` on `bg-bg` with the
  wordmark above, each inside `<Suspense>`; `forceRedirectUrl="/app"` on sign-in.
- [ ] **Step 7: Verify WS-12**: `npm run build` (needs U2 keys present), `npx tsc --noEmit`,
  `npm run lint` - all succeed with no "uncached data outside Suspense" error. Then `npm run dev`
  and check `/`, `/sign-in` and `/app` (redirect when signed out) load. Note any Next.js friction as
  an AGENTS.md feedback candidate.
- [ ] **Step 8: Commit** `feat(workspaces): clerk app shell, tokens and team page (WS-12)`

---

### Task 6: [ASK] Clerk instance settings (WS-10 config)

**Files:** none (external config); record result in `findings.md`.

- [ ] **Step 1:** With the Clerk MCP tools: `list_applications` -> pick Admuvo app ->
  `get_instance_config` + `get_instance_config_schema` for the **development** instance; record the
  current org creation limit and membership limit.
- [ ] **Step 2:** `patch_instance_config` with **`dry_run: true`**: organizations enabled,
  `max_allowed_memberships: 20`, per-user creation limit 1 (field names exactly as the schema gives
  them). Show the user the diff.
- [ ] **Step 3: [ASK]** Ask the user to approve applying it to the development instance (production
  later, at ship time). Apply only after a yes; read the config back and record both values in
  `findings.md` (WS-10 config check).

---

### Task 7: E2E journeys (WS-1, WS-8, WS-9, WS-10)

**Files:**
- Create: `e2e/global.setup.ts` (`clerkSetup()` from `@clerk/testing/playwright`), `e2e/auth.spec.ts`,
  `e2e/team.spec.ts`
- Modify: `playwright.config.ts` (`webServer: { command: 'npm run build && npm start', url: 'http://localhost:3000', reuseExistingServer: !process.env.CI }`,
  a `setup` project that `globalSetup` depends on)

**Interfaces:**
- Produces: helper `signInAs(page, who: 'admin' | 'member')` in `e2e/helpers/auth.ts` using
  `@clerk/testing` `clerk.signIn` with users from env names `E2E_ADMIN_EMAIL`, `E2E_MEMBER_EMAIL`
  (values in `.env.local`, set by the user). Every later module's E2E uses it.

- [ ] **Step 1: [ASK]** Ask the user to approve creating in the Clerk **development** instance:
  two test users (admin, member) and one test org with the admin as `org:admin` and the member as
  `org:member` (Clerk MCP `create_user`; org via Clerk dashboard or API). The user puts the emails
  in `.env.local`.
- [ ] **Step 2: Write the specs**:
  - `WS-1 signed-out /app and /app/team redirect to /sign-in, then back to /app after sign-in`
  - `WS-8 header switcher lists Personal and the test org; choosing the org shows its name`
  - `WS-9 admin sees invite controls on /app/team and can send an invite to a +test address; member sees members but no invite or remove controls`
  - `WS-10 a user who already created one org cannot create a second` (admin creates no second org:
    the create option is disabled or errors)
- [ ] **Step 3: Run** `npm run test:e2e` - all pass. Save screenshots of the header and team page
  to `test-results/` for stage 6.
- [ ] **Step 4: Commit** `test(workspaces): e2e journeys (WS-1, WS-8, WS-9, WS-10)`; update
  `task_plan.md` Phase 1 to complete and log in `progress.md`.

---

## Criteria coverage (self-review)
| ID | Task |
|---|---|
| WS-1 | 7 | 
| WS-2 | 4 |
| WS-3 | 2 (constraint), 4 (concurrency) |
| WS-4 | 4 |
| WS-5, WS-6 | 3 |
| WS-7 | 4 |
| WS-8, WS-9 | 5 (UI), 7 (E2E) |
| WS-10 | 6 (config), 7 (E2E) |
| WS-11 | 1 |
| WS-12 | 5 (and re-checked before every later commit) |
