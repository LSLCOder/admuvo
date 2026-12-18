# Capability Map: Admuvo V1

Status: approved (2026-12-15); amended 2026-12-17 (approve action moved to chat-editing)
Source: IDEA.md

| Module id | Responsibility | Depends on |
|---|---|---|
| workspaces | Clerk sign-in, `proxy.ts` route protection, personal + org workspaces, active-workspace resolution, roles (admin/member), 1-org-per-user rule, Prisma + Neon setup | - |
| credits | Append-only credit ledger, idempotency keys, atomic reserve / settle / refund, generation receipts (waiting -> done / failed) and the cleanup job that refunds stuck receipts, monthly allowances + welcome bonus (config), price table weighted by Cloudinary cost, app-wide Cloudinary budget guard, 0-credit blocking, activity log | workspaces |
| projects | Upload (JPG/PNG/WebP, <=10 MB, >=512 px) to Cloudinary, project list/open/rename/delete with role rules, approved-version column + list badge | workspaces |
| generation | 1-4 concepts via generative background replace + drop shadow, scene presets, progressive results, 60 s timeout, per-concept refund, provider refusals | projects, credits |
| chat-editing | Saved chat (with author), LLM -> structured command from a fixed list, our code -> Cloudinary transformation, finished image of each AI edit saved as its own Cloudinary asset (next edit starts from it), version tree, next-step chips, compare slider, continue from any version, approve a version | generation, credits |
| finishing | Headline overlay (3 presets, 3 positions, free suggestions), resize 1:1 / 4:5 / 16:9 with generative fill, platform preview with safe zones, PNG/JPG download | chat-editing |

Build order: workspaces -> credits, projects (parallel) -> generation -> chat-editing -> finishing

Each module gets its own spec in `spec/SPEC-<module-id>.md`, written and approved in this order.
`spec/SPEC-workspaces.md` also carries the project-wide sections (stack, commands, structure, code
style, testing strategy, boundaries) that the other module specs inherit.
