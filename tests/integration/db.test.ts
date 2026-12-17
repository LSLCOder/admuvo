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
    const [{ schema }] = await db.$queryRaw<{ schema: string }[]>`select current_schema()::text as schema`
    expect(schema).toBe('test')
  })
})
