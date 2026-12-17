import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
vi.mock('@/lib/credits/budget', () => ({
  getBudgetStatus: vi.fn(async () => ({ paused: false, usedPercent: 10 })),
  resetBudgetCacheForTests: vi.fn(),
}))
vi.mock('@/lib/auth/policy', async (orig) => {
  const actual = await orig<typeof import('@/lib/auth/policy')>()
  return { ...actual, can: vi.fn(actual.can) }
})

import { db } from '@/lib/db'
import { can } from '@/lib/auth/policy'
import { Forbidden } from '@/lib/auth/errors'
import { getBudgetStatus } from '@/lib/credits/budget'
import { reserve } from '@/lib/credits/reserve'
import { getActivity, getBalance } from '@/lib/credits/read'
import { resetDb } from '../setup/db'
import { balances, grant, makeCtx, uid } from './helpers/credits'

const at = (iso: string) => vi.setSystemTime(new Date(iso))

beforeEach(async () => {
  await resetDb()
  vi.useFakeTimers({ toFake: ['Date'] })
  at('2026-12-17T12:00:00Z')
})
afterEach(() => {
  vi.useRealTimers()
})

describe('getBalance', () => {
  it('CR-13 getBalance and getActivity never include another workspace\'s entries', async () => {
    const a = await makeCtx('ORG', uid())
    const b = await makeCtx('ORG', uid())
    await grant(a.workspaceId, 'MONTHLY', 30)
    await grant(b.workspaceId, 'MONTHLY', 7)
    await grant(b.workspaceId, 'BONUS', 3)
    expect(await getBalance(a)).toMatchObject({ total: 30, monthly: 30, bonus: 0 })
    expect(await getBalance(b)).toMatchObject({ total: 10, monthly: 7, bonus: 3 })
    const rows = (await getActivity(a)).rows
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'GRANT_MONTHLY', amount: 30 })
    expect((await getActivity(b)).rows).toHaveLength(2)
  })

  it('CR-7 getBalance in a new month writes the grant once and reports the reset date', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 5)
    at('2027-01-03T08:00:00Z')
    const first = await getBalance(ctx)
    expect(first).toMatchObject({ total: 30, monthly: 30, bonus: 0, paused: false })
    expect(first.resetsAt).toEqual(new Date('2027-02-01T00:00:00Z'))
    await getBalance(ctx)
    const grants = await db.creditEntry.count({ where: { workspaceId: ctx.workspaceId, kind: 'GRANT_MONTHLY' } })
    expect(grants).toBe(2) // December (helper) + January, never twice
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 30, bonus: 0 })
  })

  it('CR-12 getBalance reports paused from the budget guard', async () => {
    vi.mocked(getBudgetStatus).mockResolvedValueOnce({ paused: true, usedPercent: 95 })
    const ctx = await makeCtx('ORG', uid())
    expect((await getBalance(ctx)).paused).toBe(true)
  })

  it('CR-13 a negative ledger bucket is never displayed below zero', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 30)
    await db.creditEntry.create({ data: { workspaceId: ctx.workspaceId, kind: 'RESERVE', bucket: 'MONTHLY', amount: -35 } })
    await db.creditEntry.create({ data: { workspaceId: ctx.workspaceId, kind: 'GRANT_WELCOME', bucket: 'BONUS', amount: 4, grantKey: 'x:neg' } })
    expect(await getBalance(ctx)).toMatchObject({ total: 4, monthly: 0, bonus: 4 })
  })

  it('CR-6 getBalance sweeps the active workspace\'s stuck receipts first', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const r = await reserve(ctx, { action: 'concept', idempotencyKey: 'k' })
    if (!r.ok) throw new Error('reserve failed')
    expect((await getBalance(ctx)).total).toBe(8) // fresh receipt: not stuck yet
    at('2026-12-17T12:06:00Z')
    expect((await getBalance(ctx)).total).toBe(10)
    expect((await db.receipt.findUniqueOrThrow({ where: { id: r.receiptId } })).status).toBe('FAILED')
  })
})

describe('getActivity', () => {
  it('CR-14 activity newest first with actor, action, project, amount, status; refunds and expiries listed', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    at('2026-12-17T12:01:00Z')
    const r = await reserve(ctx, { action: 'background', idempotencyKey: 'k', projectId: 'proj_1' })
    if (!r.ok) throw new Error('reserve failed')
    at('2026-12-17T12:07:00Z')
    await getBalance(ctx) // sweeps: refund
    at('2027-01-02T00:00:00Z')
    await getBalance(ctx) // rolls: expire + new grant

    const { rows, nextCursor } = await getActivity(ctx)
    expect(nextCursor).toBeNull()
    const times = rows.map((x) => x.createdAt.getTime())
    expect(times).toEqual([...times].sort((x, y) => y - x))
    expect(rows.map((x) => x.kind)).toEqual(expect.arrayContaining(['GRANT_MONTHLY', 'RESERVE', 'REFUND', 'EXPIRE']))
    const reserveRow = rows.find((x) => x.kind === 'RESERVE')!
    expect(reserveRow).toMatchObject({
      actorUserId: ctx.userId,
      action: 'BACKGROUND',
      projectId: 'proj_1',
      amount: -2,
      bucket: 'MONTHLY',
      receiptStatus: 'FAILED',
    })
    const refund = rows.find((x) => x.kind === 'REFUND')!
    expect(refund).toMatchObject({ amount: 2, action: 'BACKGROUND', receiptStatus: 'FAILED' })
    const expire = rows.find((x) => x.kind === 'EXPIRE')!
    expect(expire).toMatchObject({ action: null, projectId: null, receiptStatus: null })
    expect(expire.amount).toBeLessThan(0)
  })

  it('CR-14 50 per page; cursor returns the next page with no overlap or gap (120 entries -> 50, 50, 20)', async () => {
    const ctx = await makeCtx('ORG', uid())
    const base = new Date('2026-12-01T00:00:00Z').getTime()
    await db.creditEntry.createMany({
      data: Array.from({ length: 120 }, (_, i) => ({
        workspaceId: ctx.workspaceId,
        kind: 'GRANT_WELCOME' as const,
        bucket: 'BONUS' as const,
        amount: 1,
        grantKey: `bulk:${ctx.workspaceId}:${i}`,
        // 3 entries share each timestamp so the id tiebreak is exercised
        createdAt: new Date(base + Math.floor(i / 3) * 1000),
      })),
    })
    const p1 = await getActivity(ctx)
    expect(p1.rows).toHaveLength(50)
    expect(p1.nextCursor).toEqual(expect.any(String))
    const p2 = await getActivity(ctx, { cursor: p1.nextCursor! })
    expect(p2.rows).toHaveLength(50)
    const p3 = await getActivity(ctx, { cursor: p2.nextCursor! })
    expect(p3.rows).toHaveLength(20)
    expect(p3.nextCursor).toBeNull()
    const ids = [...p1.rows, ...p2.rows, ...p3.rows].map((r) => r.id)
    expect(new Set(ids).size).toBe(120)
    const all = await db.creditEntry.findMany({
      where: { workspaceId: ctx.workspaceId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    })
    expect(ids).toEqual(all.map((r) => r.id))
  })

  it('CR-14 exactly 50 entries -> one page with no next cursor', async () => {
    const ctx = await makeCtx('ORG', uid())
    await db.creditEntry.createMany({
      data: Array.from({ length: 50 }, (_, i) => ({
        workspaceId: ctx.workspaceId, kind: 'GRANT_WELCOME' as const, bucket: 'BONUS' as const, amount: 1, grantKey: `e:${ctx.workspaceId}:${i}`,
      })),
    })
    const p = await getActivity(ctx)
    expect(p.rows).toHaveLength(50)
    expect(p.nextCursor).toBeNull()
  })

  it.each([
    ['not base64 json', '%%%'],
    ['json null', Buffer.from('null').toString('base64url')],
    ['wrong shape', Buffer.from(JSON.stringify({ t: 'nope', i: 5 })).toString('base64url')],
  ])('CR-14 a malformed cursor (%s) is treated as the first page', async (_n, cursor) => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    expect((await getActivity(ctx, { cursor })).rows).toHaveLength(1)
  })

  it('CR-14 getActivity sweeps stuck receipts first', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    await reserve(ctx, { action: 'concept', idempotencyKey: 'k' })
    at('2026-12-17T12:06:00Z')
    expect((await getActivity(ctx)).rows.map((r) => r.kind)).toContain('REFUND')
  })

  it('CR-14 throws Forbidden when the policy denies credits.viewLog', async () => {
    const ctx = await makeCtx('ORG', uid())
    vi.mocked(can).mockReturnValueOnce(false)
    await expect(getActivity(ctx)).rejects.toBeInstanceOf(Forbidden)
  })
})
