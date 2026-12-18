# Admuvo - Design System (V1)

Status: approved (2026-12-17)
Sources: `ui-ux-pro-max` design-system search ("AI creative studio SaaS image editor": Minimalism &
Swiss style, neutral canvas plus one creative accent), adjusted for Admuvo; specs in `spec/`.

## Principles
1. **The product photo is the hero.** The UI is neutral (zinc greys) so users judge the image, not
   the chrome. Color is used only for actions, credits and status.
2. **Cost is always visible before a charge.** Every paid button shows its credit price; free actions
   say "Free" where it matters.
3. **Every wait has a state.** Loading cards, pending versions, refunded failures: nothing spins
   without words.
4. **Calm and quick.** Small, fast motion (150-250 ms); no bouncing on working screens.

Light mode only in V1 (dark mode deferred). Minimum supported width 360 px.

## Color tokens
Defined once in `app/globals.css` as Tailwind 4 `@theme` variables; components use only the semantic
names (`bg-surface`, `text-muted`, `bg-accent`...), never raw hex.

| Token | Hex | Use | Contrast checked |
|---|---|---|---|
| `--color-bg` | `#FAFAF9` | page background | ink on it 17.0:1 |
| `--color-surface` | `#FFFFFF` | cards, panels, chat | - |
| `--color-stage` | `#F4F4F5` | area behind the image canvas | muted text 7.0:1 |
| `--color-border` | `#E4E4E7` | hairlines, inputs | - |
| `--color-ink` | `#18181B` | text, primary buttons (fill) | white on it 17.7:1 |
| `--color-muted` | `#52525B` | secondary text | 7.7:1 on white |
| `--color-subtle` | `#71717A` | captions, timestamps (>= 14 px only) | 4.8:1 on white |
| `--color-accent` | `#FF5A36` | brand coral: main CTA fill (Generate, Apply), selected chip, focus accents | ink text on it 5.7:1 (**never white text**) |
| `--color-accent-ink` | `#C2340F` | accent as text or link on white | 5.5:1 |
| `--color-accent-soft` | `#FFF1EC` | accent backgrounds (confirm card, selected states) | accent-ink on it 5.0:1 |
| `--color-credit` | `#B45309` | credit amounts, "costs 2" labels | 5.0:1 on white |
| `--color-success` | `#15803D` | ready, approved, refunded | 5.0:1 |
| `--color-danger` | `#DC2626` | failed, delete | 4.8:1 |
| `--color-focus` | `#18181B` | 2 px focus ring + 2 px offset | - |

Status never relies on color alone: every status has an icon and a word ("Approved", "Failed -
refunded").

## Typography
Loaded with `next/font/google` in `app/layout.tsx` (self-hosted, no layout shift), replacing the
scaffold's Geist.

| Role | Font | Weights |
|---|---|---|
| Display and headings | **Outfit** | 600, 700 |
| UI and body | **Inter** | 400, 500, 600 |
| Numbers (credits, sizes) | Inter with `tabular-nums` | 500 |

| Step | Size / line height | Use |
|---|---|---|
| display | 48/52 (mobile 36/40), Outfit 700 | landing hero |
| h1 | 30/36, Outfit 700 | page titles |
| h2 | 22/28, Outfit 600 | section titles |
| h3 | 17/24, Inter 600 | card titles |
| body | 15/24, Inter 400 | default text, chat |
| small | 13/20, Inter 500 | labels, chips, captions |

Body text is never under 13 px; inputs use 16 px to avoid iOS zoom.

## Space, radius, elevation
- **Spacing:** 4 px base; scale 4, 8, 12, 16, 24, 32, 48, 64. Panels pad 16 (mobile) / 24 (desktop).
- **Radius:** 8 inputs and chips, 12 cards and panels, 16 image canvas, 999 pills.
- **Elevation:** flat by default with 1 px borders. One shadow level, `0 1px 2px rgb(0 0 0 / 0.06),
  0 8px 24px rgb(0 0 0 / 0.06)`, only for popovers, menus and the sticky generate bar.
- **Layout widths:** app content max 1280 px; landing max 1120 px; reading text max 640 px.

## Motion
- 150 ms hover/press, 200 ms panel and chip entry, 250 ms image cross-fade between versions.
- Ease `cubic-bezier(0.2, 0, 0, 1)` in, exits 30% faster than entries.
- Concept cards fade and scale in (0.96 -> 1) one by one as they finish; loading cards use a soft
  shimmer, not a spinner.
- Only `opacity` and `transform` are animated. `prefers-reduced-motion` removes shimmer and scaling
  (instant cross-fade).
- No animation library in V1: CSS transitions only.

## Icons
**Lucide** (`lucide-react`), 20 px in the UI and 16 px in chips, stroke 1.75. No emoji as icons.
Icon-only buttons always have an `aria-label` and a tooltip. *(New dependency: approving this file
approves `lucide-react`.)*

## Components
| Component | Spec |
|---|---|
| **Button** | Variants: `primary` (ink fill, white text), `accent` (coral fill, ink text; one per screen, the main paid or final action), `secondary` (white, border), `ghost`, `danger`. Height 40 (44 on touch), radius 8. Paid buttons end with a credit tag: "Generate 4 concepts · 8 credits". Loading keeps width and shows a label ("Generating..."). |
| **CreditPill** (header) | "18 credits · resets Jan 1"; amber number, tabular. Turns into "Paused - AI busy" when the budget guard pauses. Click opens the activity log. |
| **UploadDropzone** | Dashed border on stage grey, icon, "Drop a product photo or browse", rules line "JPG, PNG, WebP · up to 10 MB · at least 512 px". Error shown inside the zone in danger color with the reason. Progress bar during upload. |
| **ProjectCard** | Square thumbnail (radius 12), name, creator avatar, "Updated 2 h ago", green "Approved" badge with check icon. Whole card is the link; a menu holds rename/delete. |
| **PresetChips** | Horizontal row of 6 scene presets, each a small illustrated swatch plus label; selected = accent-soft background, accent-ink text. |
| **CountPicker** | Segmented 1-4 with the running cost under it; unaffordable counts disabled with a tooltip giving the reset date. |
| **ConceptCard** | States: *loading* (shimmer, "Building scene..."), *ready* (image, "Use this concept" button), *failed* (danger icon, reason, "2 credits refunded" in green, "Try again · 2 credits"). |
| **Workspace layout** | Desktop (>= 1024): left = image stage (stage grey, image centered, compare toggle, size tabs above), right = 400 px panel with tabs **Chat · Adjust · Finish**; version timeline as a strip under the image. Tablet: panel becomes a bottom sheet. Mobile: image on top, tabs below. |
| **ChatMessage** | User messages right-aligned on ink-free light grey bubbles with author initials (teammates distinguishable); assistant messages left, plain text, with a small version thumbnail link when an edit was made. Timestamps in subtle. Enter sends, Shift+Enter new line, IME-safe. |
| **ConfirmCard** (paid command typed in chat) | Accent-soft card: icon, "Replace background with 'beach at sunset'", credit tag "2 credits", buttons **Apply** (accent) and **Cancel** (ghost). |
| **Chip** (next-step and extra commands) | Pill, border, 13 px; free chips plain; paid chips end with an amber "1" credit badge. Max 3 shown, wraps, never truncates mid-word. |
| **QuickControls** (Adjust tab) | Labeled sliders (brightness, contrast, warmth, vibrance) with value readout and reset; 6 filter thumbnails; sharpen and vignette sliders; zoom slider and flip button. Each commit shows a small "Saved as v7" toast. |
| **VersionTimeline** | Horizontal thumbnails (64 px) of the current branch, labeled v1, v2...; current outlined in ink; approved has a green check; pending shows shimmer; a branch icon opens the branch picker. Menu per version: Continue from here, Compare, Approve. |
| **CompareSlider** | Two images overlaid with a draggable vertical handle (keyboard: arrows move 5%), labels "v3" / "v7" in the corners. |
| **SizeTabs** | Original · 1:1 · 4:5 · 16:9. Generating a size shows shimmer over the stage; padded fallback shows an info note "Simple background used - AI fill is paused". |
| **HeadlinePanel** (Finish tab) | Text field (60-character counter), preset buttons Bold / Elegant / Minimal shown in their own font, position buttons Top / Center / Bottom, "Suggest headlines" (sends to chat). |
| **PreviewFrame** | Generic, unbranded phone and feed frames (grey placeholder avatar and bars), safe zones shaded with diagonal hatching and labeled; overlap warning in amber. |
| **DownloadMenu** | Format choice PNG / JPG, size from the current tab, one button "Download 4:5 JPG". |
| **ActivityTable** | Date, who, what, project, amount (+ green / - ink, tabular), status badge; refunds and expiries as their own rows; "Load more". Mobile: stacked rows. |
| **EmptyState** | Small line illustration, one sentence, one button (e.g. "Upload your first product photo"). |
| **Toast** | Bottom center, ink background, white text, 4 s, with action link when useful ("Undo" not offered: versions are append-only). |

### Clerk components
`<ClerkProvider appearance>` maps to the tokens: `colorPrimary` ink, `colorForeground` ink,
`colorMutedForeground` muted, `colorBackground` surface, `borderRadius` 8 px, font Inter. Sign-in and
sign-up pages center the Clerk card on `bg` with the Admuvo wordmark above it.

## Screens (structure)
| Screen | Layout |
|---|---|
| **Landing** `/` | Header (wordmark, Sign in, accent "Start free"). Hero: headline + subline + CTA, right side a before/after product shot. 3-step strip (Upload · Describe · Refine). Feature grid of 6 (concepts, chat edits, versions, sizes and headline, teams, safe credits). Free-plan box (20 credits a month, no card). Final CTA. Footer. |
| **App header** | Wordmark, OrganizationSwitcher, CreditPill, "New project" button, UserButton. |
| **Projects** `/app` | Title + "New project"; grid of ProjectCards (2 / 3 / 4 columns); empty state; "Load more". |
| **New** `/app/new` | Centered UploadDropzone, then redirect. |
| **Project** `/app/projects/[id]` | Before a concept is chosen: original image + describe panel (PresetChips, description, CountPicker, Generate) + ConceptCard grid. After: the workspace layout above. |
| **Team** `/app/team` | Clerk OrganizationProfile inside the app frame; members see read-only. |
| **Activity** `/app/activity` | Balance summary (monthly, bonus, resets on) + ActivityTable. |

## Accessibility checklist
- Contrast as in the table; accent coral never carries white text or small text on white.
- Visible 2 px focus rings on everything interactive; logical tab order (stage -> panel tabs -> chat
  input).
- Touch targets >= 44 px on touch layouts; 8 px between targets.
- Chat log is an `aria-live="polite"` region; concept and rendition status changes are announced.
- Images have alt text from the version ("Version 7 - background: beach at sunset").
- Sliders are native range inputs with labels and value text.

## Out of scope for V1 design
Dark mode, custom themes per workspace, animated onboarding tour, mobile-native gestures beyond tap
and slide.
