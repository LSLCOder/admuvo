# AdMuse - Idea

## Problem
Small sellers have decent product photos but no designer. Turning a photo into a polished ad for
Instagram, Facebook or a store banner takes Photoshop skills or an agency.

## Who it's for
Small e-commerce sellers (Shopify, Etsy, Amazon) and small marketing teams who need an ad in minutes.

## Core job
Upload a product photo -> describe the ad -> get 1-4 concepts -> pick one -> refine it by chatting ->
add a headline -> resize (1:1, 4:5, 16:9) -> download. Every chat message and every edit is saved.

## Key decisions
- **Product stays real.** AI builds scenes, mood and lighting around the product (Cloudinary generative
  background replace); the product pixels are never altered.
- **Concepts:** user picks 1-4 (default 4); cost shown first. Concepts appear one by one; a concept that
  fails or takes over 60 s is marked "failed, try again" and refunded, and the rest are kept.
- **Chat editing:** Claude reads the message and returns ONE structured command from a fixed list
  (background, remove object, recolor, lighting, color, filter, sharpen, vignette, crop/zoom/flip,
  headline). Our code turns that command into the
  Cloudinary transformation; the model never writes transformation strings. Unsupported request ->
  plain reply, no change, no charge.
- **One command per message.** If a message asks for two edits, the first is applied and the second is
  offered as a one-tap chip.
- **Quick controls:** sliders (brightness, contrast, warmth, vibrance), filter buttons and crop presets
  next to the image apply standard edits directly, with no Claude call.
- **Direct chips:** a next-step chip already carries its command, so tapping it skips Claude.
- **Message cap:** at most 200 chat messages per user per day (UTC), to protect the Claude bill.
- **Version history:** every applied edit is a new, append-only version; the user can go back to any.
  After each AI edit the finished image is saved, and the next edit starts from that saved image.
- **Generation receipts:** each paid generation gets a receipt row (waiting -> done / failed). A small
  cleanup job refunds any receipt stuck in "waiting" too long.
- **Headline:** user types it, or asks the chat to suggest 3 options. Drawn by our code as a Cloudinary
  text overlay: 3 presets (bold, elegant, minimal), position top/center/bottom, re-placed after resize.
- **Resize:** 1:1, 4:5, 16:9 with generative fill, so the product is never cropped.
- **Download:** PNG or high-quality JPG at full resolution, one size per download.
- **Projects:** one upload = one project (original, description, concepts, messages with author,
  versions). Listed, reopenable, deletable.
- **Uploads:** JPG/PNG/WebP, <=10 MB, short side >=512 px; checked in browser and on server before any
  charge.
- **Accounts and teams:** Clerk sign-in. Personal workspace plus Clerk Organizations with email invites.
  Projects belong to the active workspace. Admin: invite/remove, delete any project. Member: create/edit,
  delete own. Shared chats are not live; teammates see changes on open/refresh.
- **Credits (free tier only, no billing):** personal workspace 20 credits/month; org workspace 30
  credits/month shared by the whole team (not added to members' personal credits). New accounts get a
  one-time 10-credit welcome bonus. Monthly grants reset on the 1st (UTC). All amounts and prices are
  config values, raised if the Cloudinary plan is upgraded. Each user can create at most 1 org; teams
  are capped at 20 members (Clerk free maximum). No watermark while there is no paid plan.
- **Prices follow real Cloudinary cost:** 2 credits per concept and per background edit (background
  replace = 230 Cloudinary transformations); 1 credit per remove-object or recolor edit (50 each).
  **Free:** standard (non-generative) edits - lighting, color, filters, sharpen, vignette, crop/zoom/
  flip - plus headline, suggestions, download, messages that change nothing, and resize (generative
  fill, 50 transformations, cached per version + size so each size is generated once).
- **App-wide budget guard:** the server reads Cloudinary usage and pauses paid AI actions for everyone,
  with a clear message, before the Cloudinary plan's monthly quota runs out (threshold in config).
- **Safe credits:** client-generated idempotency key per action with a DB unique constraint; append-only
  credit ledger (balance = sum of rows); balance check and reservation in one transaction; automatic
  refund row when AI or Cloudinary fails or refuses. Never double-charges on double clicks, retries or
  concurrent requests.
- **At 0 credits:** viewing, headline, resize and download still work; paid actions are blocked with
  the reset date and "paid plans coming soon".
- **Safety:** no own moderation in v1; rely on Cloudinary/Anthropic refusals (clear message + refund).
- **Stack:** Next.js 16, Clerk, Prisma + Neon Postgres, Cloudinary, Anthropic API. Keys live in
  `.env.local`, which is never committed.

## Stand-out features (v1)
- **Realistic grounding:** every concept gets a soft shadow under the product (Cloudinary drop shadow,
  optional reflection) so it sits in the scene instead of looking pasted on. No extra credits.
- **Scene presets:** one-tap starting points on the describe step (Studio white, Marble luxury, Cozy
  kitchen, Outdoor lifestyle, Holiday, Bold color pop). Each fills an editable scene prompt.
- **Next-step chips:** after each version, 3 tappable suggestions drawn from the same fixed command list
  (e.g. "Warmer light", "Remove clutter", "Add headline"). Tapping one applies its command directly.
- **Platform preview:** show the ad inside a mock Instagram post, Instagram story and Facebook feed post,
  with safe zones marked so the headline isn't hidden by platform UI. No generation, no credits.
- **Compare and branch:** before/after slider between any two versions, thumbnail timeline, and
  "continue from here" on an older version without deleting newer ones (versions form a tree).
- **Approve a version:** any workspace member can mark one version per project "Approved"; the project
  list shows the approved thumbnail and status.
- **Credit activity log:** per workspace, who spent which credits on what, including refunds and the
  monthly reset; read straight from the credit ledger.

## Explicitly out of v1
Billing and payments, video ads, brand kits, posting to social networks, multiple products in one ad,
live collaboration (presence, typing), own content moderation, mobile apps, "more like this"
regeneration, ad copy pack (captions, hashtags), read-only public share links.

## Next (v1.1)
- **Replace object** chat command (Cloudinary generative replace, 120 transformations).
- **"Fix my photo"** on upload (Cloudinary restore / enhance, 100 transformations) for blurry phone
  photos.

## Open risks
- **Cloudinary capacity:** the free plan has 25 credits/month for the whole app (1 credit = 1,000
  transformations, shared with storage and bandwidth), roughly 20 full 4-concept generations a month.
  The budget guard protects it; real use needs a paid Cloudinary plan. Whether generative AI is
  enabled on the free plan is unconfirmed - check in the account. Latency 5-30 s; quality varies.
- **LLM misreads a request:** mitigated by the fixed command list and a "nothing changed" path.
- **Credit ledger correctness** under concurrency: the riskiest code; it gets the heaviest tests.
- **Free-tier abuse** (many accounts or orgs farming credits): only partly limited by the 1-org rule.
- **Next.js 16** differs from older versions (`proxy.ts`, new APIs): read `node_modules/next/dist/docs`
  before writing code.
- **Nothing is wired yet:** Clerk, Prisma and Cloudinary packages, env vars and the Neon database
  still need setting up.
