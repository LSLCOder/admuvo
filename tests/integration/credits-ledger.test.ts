import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '@/lib/db'
import { qualifiedTable } from '@/lib/db-tables'

let wsId: string
beforeEach(async () => {
  const ws = await db.workspace.create({ data: { kind: 'PERSONAL', clerkUserId: `user_${Math.random()}` } })
  wsId = ws.id
})

const entry = () =>
  db.creditEntry.create({ data: { workspaceId: wsId, kind: 'GRANT_MONTHLY', bucket: 'MONTHLY', amount: 20 } })

describe('credit ledger', () => {
  it('CR-16 raw UPDATE on CreditEntry fails because of the trigger', async () => {
    const e = await entry()
    await expect(
      db.$executeRaw`UPDATE ${qualifiedTable('CreditEntry')} SET amount = 999 WHERE id = ${e.id}`,
    ).rejects.toThrow()
    expect((await db.creditEntry.findUniqueOrThrow({ where: { id: e.id } })).amount).toBe(20)
  })
  it('CR-16 raw DELETE on CreditEntry fails because of the trigger', async () => {
    const e = await entry()
    await expect(
      db.$executeRaw`DELETE FROM ${qualifiedTable('CreditEntry')} WHERE id = ${e.id}`,
    ).rejects.toThrow()
    expect(await db.creditEntry.count({ where: { id: e.id } })).toBe(1)
  })
  it('CR-16 Prisma update/delete on CreditEntry also fail', async () => {
    const e = await entry()
    await expect(db.creditEntry.update({ where: { id: e.id }, data: { amount: 1 } })).rejects.toThrow()
    await expect(db.creditEntry.delete({ where: { id: e.id } })).rejects.toThrow()
  })
  it('receipt key is unique per workspace', async () => {
    const data = { workspaceId: wsId, actorUserId: 'u', idempotencyKey: 'k1', action: 'CONCEPT' as const, cost: 2 }
    await db.receipt.create({ data })
    await expect(db.receipt.create({ data })).rejects.toMatchObject({ code: 'P2002' })
  })
})
