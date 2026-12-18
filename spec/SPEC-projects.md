# Spec: projects - Admuvo V1

Status: approved (2026-12-17)
Module: `projects` (see `spec/capability-map.md`). Depends on: `workspaces`.
Inherits Tech Stack, Commands, Project Structure, Code Style, Testing Strategy and Boundaries from
`spec/SPEC-workspaces.md`; only deltas are listed here.

## Objective
A signed-in user uploads one product photo and gets a project: the container that later holds the
description, concepts, chat and versions. Projects belong to the active workspace, are listed,
reopened, renamed and deleted under the role rules, and the list shows each project's approved
version. Uploading is free and never touches credits.

## Rules (from IDEA.md)
| Setting | Value | Config (env, with this default) |
|---|---|---|
| Accepted formats | JPG, PNG, WebP | - |
| Max file size | 10 MB | - |
| Min short side | 512 px | - |
| Stored original, long side capped at | 3000 px | - |
| Uploads per user per day (UTC) | 20 | `UPLOADS_PER_USER_PER_DAY` |
| Project name | 1-80 chars, default from file name | - |
| Projects per list page | 24 | - |

The 3000 px cap and the daily upload limit protect the shared Cloudinary quota (storage counts against
the same 25 monthly credits as AI work). 3000 px is above anything the generative steps output.

## Module design

### Upload flow (direct to Cloudinary)
Files go straight from the browser to Cloudinary, not through our server: Vercel functions reject
request bodies over 4.5 MB, below the 10 MB limit.

1. **Browser check:** type, size and pixel size (decoded in the browser) are checked first, with a
   clear message, before anything is sent.
2. **`createUploadSignature()`** (server action): checks auth and the daily limit, makes a new
   `projectId` (cuid), and signs these parameters:
   - `folder` = `admuvo/<workspaceId>/<projectId>`
   - `public_id` = `original`
   - `allowed_formats` = `jpg,png,webp`
   - the incoming transformation `c_limit,w_3000,h_3000`
   - `timestamp`

   The client sends no folder, id or workspace; the server decides them all.
3. **Browser uploads** with `next-cloudinary`'s signed upload to Cloudinary.
4. **`createProject({ projectId, name })`** (server action):
   - Recomputes the expected public id from `ctx.workspaceId` + `projectId`.
   - Reads the asset's real format, bytes, width and height with the Cloudinary Admin API.
   - Re-checks every rule. On a failure it deletes the asset and returns the reason, with no project
     row.
   - On success it creates the `Project`, counts the upload, and redirects to
     `/app/projects/<projectId>`.
   - A replayed `projectId` that already has a project returns that project (double-click safe).

### Data
```prisma
model Project {
  id                String    @id                  // the projectId signed in step 2
  workspaceId       String
  createdBy         String                         // Clerk user id
  name              String
  originalPublicId  String                         // admuvo/<workspaceId>/<id>/original
  width             Int
  height            Int
  format            String                         // jpg | png | webp
  bytes             Int
  approvedVersionId String?                        // set by chat-editing's approve action
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  workspace         Workspace @relation(fields: [workspaceId], references: [id])
  @@index([workspaceId, updatedAt])
}

model UploadCount {                                // daily upload limit, one row per user per UTC day
  clerkUserId String
  day         DateTime @db.Date
  count       Int      @default(0)
  @@id([clerkUserId, day])
}

model AssetCleanup {                               // Cloudinary folders still to delete
  id        String   @id @default(cuid())
  prefix    String   @unique                       // admuvo/<workspaceId>/<projectId>/
  attempts  Int      @default(0)
  lastError String?
  createdAt DateTime @default(now())
}
```
- The daily limit is checked and incremented atomically with an upsert plus `count < limit`, so
  concurrent uploads can't pass it.
- Later modules' tables (concepts, messages, versions) reference `Project` with `onDelete: Cascade`.
- `Receipt.projectId` and credit entries are plain strings with no foreign key, so the credit history
  outlives the project. The activity log shows "deleted project" when a project is gone.

### Pages
| Route | What |
|---|---|
| `app/(app)/app/page.tsx` | Project list for the active workspace: newest updated first, 24 per page. Each card shows a thumbnail (approved version if set, else the original), name, creator, "Approved" badge, and updated date. Empty state links to New. |
| `app/(app)/app/new/page.tsx` | Upload page: drop zone, browser checks, progress, then redirect. |
| `app/(app)/app/projects/[projectId]/page.tsx` | Project page shell: the original image and name (rename inline), delete. Later modules fill in the generate, chat and finish steps. |

- Every read goes through `getProject(ctx, projectId)`, which queries by `id` **and**
  `ctx.workspaceId`. Unknown ids and other workspaces' projects both give `notFound()`, so we never
  reveal that a project exists.
- Thumbnails are Cloudinary delivery URLs (`c_fill,w_400,h_400,f_auto,q_auto`). They are generated
  once and cached, and they don't count as generative AI.
- Async auth reads sit inside `<Suspense>`, per Next 16.

### Actions (server actions in `lib/projects/actions.ts`)
| Action | Policy | Result |
|---|---|---|
| `createUploadSignature()` | `project.create` | signed params, or `upload_limit` |
| `createProject({ projectId, name })` | `project.create` | redirect, or a validation reason |
| `renameProject({ projectId, name })` | `project.edit` | updated name; 1-80 chars after trimming |
| `deleteProject({ projectId })` | `project.delete` (admin any, member own) | redirect to list, or `forbidden` |

**Delete:**
1. Delete the project row; cascade removes its child rows.
2. Delete the Cloudinary prefix `admuvo/<workspaceId>/<projectId>/` with the Admin API.
3. If step 2 fails, write an `AssetCleanup` row. The daily cron `app/api/cron/daily` (from
   credits) retries it, up to 5 attempts.

The user never waits on Cloudinary to see the project gone.

## New dependencies and env vars
- `cloudinary` (Node SDK, Admin API and signing) and `next-cloudinary` (upload widget, `CldImage`),
  as already planned in the workspaces spec.
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` and `NEXT_PUBLIC_CLOUDINARY_API_KEY`; the secret stays in
  `CLOUDINARY_URL`, server only.
- `UPLOADS_PER_USER_PER_DAY` (optional, default 20).

## Success Criteria
Integration tests run against real Postgres; the Cloudinary Admin API and signing are faked unless
noted. Test names quote the ID.
- **PR-1** (integration) The signature's `folder` is always `admuvo/<ctx.workspaceId>/<new id>`. It
  includes `allowed_formats=jpg,png,webp` and the `c_limit,w_3000,h_3000` incoming transformation.
  Any folder, id or workspace sent by the client is ignored.
- **PR-2** (integration) `createProject` with a `projectId` whose asset is missing, or that was
  signed for another workspace, fails and creates no row.
- **PR-3** (integration) The server re-checks the real asset:
  - a GIF, a file over 10 MB, or a short side under 512 px is rejected with its reason;
  - the asset is deleted;
  - no project row is created.
- **PR-4** (unit) The browser check rejects the same three cases with the same messages, before upload.
- **PR-5** (integration) Calling `createProject` twice with the same `projectId` (double click) creates
  one project, and both calls return it.
- **PR-6** (integration) Daily limit: the 21st upload signature request in one UTC day returns
  `upload_limit`, also when 25 requests run concurrently (exactly 20 succeed); the next UTC day resets
  it.
- **PR-7** (integration) Listing:
  - only the active workspace's projects are shown, newest updated first, 24 per page with a working
    cursor;
  - the thumbnail is the approved version when `approvedVersionId` is set, else the original.
- **PR-8** (integration) `getProject` gives not-found for an unknown id and for another workspace's
  project, so a member of org A can't open, rename or delete a project of org B or of anyone's personal
  workspace.
- **PR-9** (integration) Delete policy:
  - an admin deletes any project;
  - a member deletes their own;
  - a member deleting someone else's gets `forbidden` and nothing changes.
- **PR-10** (integration) Delete removes the project row and calls Cloudinary prefix delete. When that
  call fails, an `AssetCleanup` row is written and the daily cron retries it. Receipts and credit
  entries for the project remain.
- **PR-11** (integration) Rename trims the name and accepts 1-80 characters; an empty or 81+ character
  name is rejected.
- **PR-12** (unit) Uploading and creating a project never call `reserve()`, so no credits are used.
- **PR-13** (integration) Signed out: every action returns 401 and writes nothing (inherits WS-2).
- **PR-14** (E2E) Journey:
  1. Sign in and upload a JPG on `/app/new`.
  2. The project page opens and shows the image.
  3. Going back to `/app`, the project is first in the list.
  4. Rename it, then delete it; it's gone from the list.
- **PR-15** (E2E) A file that is too small shows the error on `/app/new` and uploads nothing.

## Boundaries (deltas)
- **Always:** build Cloudinary folders and public ids on the server from `ctx.workspaceId`; re-check
  uploads on the server with the Admin API.
- **Never:** use unsigned uploads or an upload preset that allows them; send file bytes through a
  server action or route handler; trust a public id or folder sent by the browser.
- **Ask first:** changing upload limits or the 3000 px cap.

## Out of Scope (Deferred)
- Several photos per project - one product per ad in V1.
- HEIC and other formats - JPG, PNG and WebP cover most store photos.
- "Fix my photo" (restore/enhance) on upload - planned for v1.1.
- Duplicating a project, folders and search - lists stay small for now.
- Moving a project between workspaces - projects stay where they were made.

## Open Questions
None. Resolved 2026-12-17: the approve action is specified in `chat-editing` (projects owns the
`approvedVersionId` column and the list badge); 20 uploads per user per day and a 3000 px cap approved.
