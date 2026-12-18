# Spec: finishing - Admuvo V1

Status: approved (2026-12-17)
Module: `finishing` (see `spec/capability-map.md`). Depends on: `chat-editing`.
Inherits Tech Stack, Commands, Project Structure, Code Style, Testing Strategy and Boundaries from
`spec/SPEC-workspaces.md`; only deltas are listed here.

## Objective
Turn a version into a finished ad: draw its headline on the image, extend the scene to 1:1, 4:5 or
16:9 without cropping the product, preview it inside generic social-post frames with safe zones, and
download it as PNG or JPG at full resolution. Everything here is free to the user.

## Rules (from IDEA.md)
| Setting | Value | Config (env, with this default) |
|---|---|---|
| Sizes | 1:1, 4:5, 16:9 (plus "Original") | - |
| Resize method | generative fill, product never cropped | - |
| Generative resizes per workspace per day (UTC) | 40 | `RESIZES_PER_WORKSPACE_PER_DAY` |
| Headline presets | bold, elegant, minimal | - |
| Headline positions | top, center, bottom | - |
| Headline length | 1-60 characters | - |
| Download formats | PNG; JPG at quality 95 | - |

## Module design

### Resize (renditions)
- A **rendition** is a version extended to an aspect ratio by Cloudinary generative fill (pad to the
  ratio at the image's own resolution, so nothing is upscaled or cropped). It is generated with the
  concept runner (423 polling, 60 s timeout) and **saved as its own asset**
  `admuvo/<workspaceId>/<projectId>/renditions/<versionId>-<aspect>`.
- One rendition per (version, aspect), enforced by a unique key, so each size is generated **once**.
  A double click or a teammate asking for the same size waits for, or reuses, the same rendition.
- A rendition contains the base and adjustments, **without the headline**; the headline is drawn on
  top at delivery, so editing the headline never regenerates the fill.
- **Fallback, no generation:** when the budget guard is paused, the daily resize limit is reached, or
  generative fill fails, the rendition uses plain padding instead. This is Cloudinary's automatic
  background color, with no generative AI. The rendition is marked `PADDED` with a note ("Simple
  background used - AI fill is paused") and can be regenerated with AI later.
- "Original" means no rendition: the version's own image.

### Headline overlay
`lib/finishing/headline.ts` builds the text layer from the version's `headline` (set by
`chat-editing`):
| Preset | Look |
|---|---|
| bold | heavy sans-serif, white with a dark shadow, large |
| elegant | serif, light weight, white, medium |
| minimal | small sans-serif on a semi-opaque dark band |

- The font size and text box width scale with the output width, so the headline looks the same at
  every size. Text wraps within 85% of the width, at most 3 lines.
- Each position (top, center, bottom) sits inside that size's **safe area**: a margin that keeps clear
  of the platform UI shown in the preview. The headline is re-placed for each size, so a resize never
  cuts it off.
- The text goes through the SDK's text-layer escaping; fonts come from a fixed list in our code.
- **Headline controls** (preset buttons, position buttons, text field) send `headline` commands
  through the chat-editing edits pipeline, so each change is a version. Suggestions come from chat
  (`suggest_headlines`), as already specified.

### Platform preview
- A **Preview** tab shows the current version and size inside generic, unbranded frames: a square or
  portrait feed post, a story frame (the 4:5 or 16:9 image placed as stories show it) and a landscape
  feed post.
- Safe zones are shaded (areas covered by profile bars, captions or buttons). A warning shows if the
  headline overlaps one, which shouldn't happen with the built-in positions.
- The frames are our own drawings: no platform logos or trademarks. No generation, no credits.

### Download
`GET /api/projects/[projectId]/versions/[versionId]/download?aspect=original|1x1|4x5|16x9&format=png|jpg`
1. Auth; the version must belong to a project in `ctx.workspaceId` and be READY.
2. Use the rendition for the requested aspect (an un-generated one is generated first, under the
   rules above).
3. Redirect to the Cloudinary URL for: rendition (or original) + headline overlay + format (`f_png`,
   or `f_jpg` with `q_95`) + `fl_attachment:<project-name>-<aspect>`.

The file is the image's full resolution. One size per download.

### Data
```prisma
model Rendition {
  id         String          @id @default(cuid())
  versionId  String
  projectId  String
  aspect     Aspect
  status     RenditionStatus @default(PENDING)   // PENDING | READY | PADDED | FAILED
  publicId   String?
  width      Int?
  height     Int?
  createdAt  DateTime        @default(now())
  project    Project         @relation(fields: [projectId], references: [id], onDelete: Cascade)
  @@unique([versionId, aspect])
}
enum Aspect          { SQUARE PORTRAIT LANDSCAPE }      // 1:1, 4:5, 16:9
enum RenditionStatus { PENDING READY PADDED FAILED }

model ResizeCount {                                   // generative resizes per workspace per UTC day
  workspaceId String
  day         DateTime @db.Date
  count       Int      @default(0)
  @@id([workspaceId, day])
}
```
- A resize request goes through `POST /api/projects/[projectId]/versions/[versionId]/renditions`
  (a Route Handler, because it can take up to 60 s).
- A PENDING rendition older than 2 minutes is treated as stale and may be retried.

## New env vars
`RESIZES_PER_WORKSPACE_PER_DAY` (optional, default 40).

## Success Criteria
Integration tests run against real Postgres with a fake Cloudinary client. Test names quote the ID.
- **FI-1** (unit) The rendition transformation pads to the exact ratio with generative fill, never
  crops, and never upscales: the output's long side is no larger than the source's.
- **FI-2** (integration) Asking for the same (version, aspect) twice, or concurrently, generates once;
  the second request gets the same rendition.
- **FI-3** (integration) A READY rendition is saved under `.../renditions/<versionId>-<aspect>` and
  reused by preview and download.
- **FI-4** (integration) Fallbacks:
  - with the budget guard paused, the 41st generative resize of the day, or a failed fill, the
    rendition is PADDED with plain padding and a note, and no generative call is made (or the failed
    one isn't retried);
  - it can be regenerated later.
- **FI-5** (unit) Headline layer:
  - each preset gives its own fixed font, color and style;
  - top, center and bottom stay inside the safe area for all 4 sizes;
  - the font size scales with the output width;
  - text wraps at 85% of the width.
- **FI-6** (unit) Headline text with commas, slashes, emoji and quotes is escaped, and the URL renders
  the literal text; text over 60 characters is rejected.
- **FI-7** (integration) Changing a headline creates a new version without regenerating the
  rendition: the same rendition with a different overlay.
- **FI-8** (integration) Download:
  - returns a redirect to an attachment URL with the right format (PNG, or JPG at q_95), the
    rendition and the overlay, named after the project and size;
  - another workspace's version gives not found; signed out gives 401.
- **FI-9** (integration) Nothing in this module calls `reserve()`: resizing, headlines, preview and
  download cost no credits.
- **FI-10** (unit) The preview frames' safe-zone boxes match the headline safe areas, and the overlap
  warning shows only when the headline box enters a shaded zone.
- **FI-11** (E2E, fake providers) Journey:
  1. Add a headline "Summer Sale" (bold, bottom).
  2. Switch to 4:5: the image shows the extended scene with the headline inside the safe area.
  3. Open Preview and see the frames.
  4. Download a JPG: a file named `<project>-4x5.jpg` arrives.
- **FI-12** (E2E, fake providers) With the fake budget guard paused, choosing 16:9 shows the padded
  image and the "AI fill is paused" note.
- **FI-13** (manual, real Cloudinary, ask first) One real 16:9 generative fill and one headline
  download: the product is uncropped and the text is readable. This uses real quota, so it runs only
  with your OK.

## Boundaries (deltas)
- **Always:** build overlays and fills only in `lib/finishing/`; escape headline text with the SDK
  helper; use the safe areas for every position.
- **Never:** use platform logos or trademarks in the preview; regenerate a rendition that is READY.
- **Ask first:** running FI-13; changing fonts, presets or the daily resize limit.

## Out of Scope (Deferred)
- 9:16 story size as a download - the story preview shows 4:5 or 16:9; a native 9:16 size can come
  later.
- Custom fonts, colors and free text placement - brand kits are out of V1.
- Downloading several sizes at once (zip) - one size per download (IDEA.md).
- Private (signed) Cloudinary delivery - URLs carry unguessable ids; signed delivery can come later.

## Open Questions
None. Resolved 2026-12-17: 40 generative resizes per workspace per day with plain-padding fallback;
public Cloudinary URLs with unguessable ids in V1.
