import { describe, it, expect } from 'vitest'
import { db } from '@/lib/db'

describe('database', () => {
  it('WS-3 workspace table enforces one row per Clerk user', async () => {
    await db.workspace.create({ data: { kind: 'PERSONAL', clerkUserId: 'user_a' } })
    await expect(
      db.workspace.create({ data: { kind: 'PERSONAL', clerkUserId: 'user_a' } }),
    ).rejects.toMatchObject({ code: 'P2002' })
  })

  it('integration tests run in schema test, never public', async () => {
    await db.workspace.create({ data: { kind: 'PERSONAL', clerkUserId: 'user_schema_probe' } })
    const [inTest] = await db.$queryRaw<{ n: number }[]>`select count(*)::int as n from "test"."Workspace" where "clerkUserId" = 'user_schema_probe'`
    const [inPublic] = await db.$queryRaw<{ n: number }[]>`select count(*)::int as n from "public"."Workspace" where "clerkUserId" = 'user_schema_probe'`
    expect(inTest.n).toBe(1)
    expect(inPublic.n).toBe(0)
  })
})
