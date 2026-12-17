import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
const budget = vi.hoisted(() => ({
  getBudgetStatus: vi.fn(async () => ({ paused: false, usedPercent: 10 as number | null })),
  resetBudgetCacheForTests: vi.fn(),
}))
vi.mock('@/lib/credits/budget', () => budget)

import { db } from '@/lib/db'
import { reserve } from '@/lib/credits/reserve'
import { bucketBalances, ensureMonthRolled, lockWorkspace } from '@/lib/credits/ledger'
import { TX_OPTIONS } from '@/lib/credits/types'
import { qualifiedTable } from '@/lib/db-tables'
import { resetDb } from '../setup/db'
import { balances, grant, makeCtx, uid } from './helpers/credits'

const at = (iso: string) => vi.setSystemTime(new Date(iso))

beforeEach(async () => {
  await resetDb()
  budget.getBudgetStatus.mockClear()
  budget.getBudgetStatus.mockImplementation(async () => ({ paused: false, usedPercent: 10 }))
  vi.useFakeTimers({ toFake: ['Date'] })
  at('2026-12-17T12:00:00Z')
})
afterEach(() => {
  vi.useRealTimers()
})

const receipts = (workspaceId: string) => db.receipt.findMany({ where: { workspaceId } })
const entries = (workspaceId: string, kind?: 'RESERVE' | 'GRANT_MONTHLY' | 'GRANT_WELCOME' | 'EXPIRE') =>
  db.creditEntry.findMany({ where: { workspaceId, ...(kind ? { kind } : {}) }, orderBy: { grantKey: 'asc' } })

describe('reserve()', () => {
  it('CR-1 two concurrent reserves with the same key -> one receipt, one charge, same receiptId', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const [a, b] = await Promise.all([
      reserve(ctx, { action: 'concept', idempotencyKey: 'click-1' }),
      reserve(ctx, { action: 'concept', idempotencyKey: 'click-1' }),
    ])
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    expect(a.receiptId).toBe(b.receiptId)
    expect([a.replayed, b.replayed].sort()).toEqual([false, true])
    expect(await receipts(ctx.workspaceId)).toHaveLength(1)
    expect(await entries(ctx.workspaceId, 'RESERVE')).toHaveLength(1)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 8, bonus: 0 })
  })

  it('CR-2 retry after DONE replays (replayed: true), no new charge', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const first = await reserve(ctx, { action: 'background', idempotencyKey: 'k' })
    expect(first.ok).toBe(true)
    if (!first.ok) throw new Error('expected ok')
    await db.receipt.update({ where: { id: first.receiptId }, data: { status: 'DONE', settledAt: new Date() } })
    const again = await reserve(ctx, { action: 'background', idempotencyKey: 'k' })
    expect(again).toEqual({ ok: true, receiptId: first.receiptId, cost: 2, replayed: true, status: 'DONE' })
    expect(await entries(ctx.workspaceId, 'RESERVE')).toHaveLength(1)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 8, bonus: 0 })
  })

  it('CR-2 retry while WAITING replays the same receipt, never a second charge', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const first = await reserve(ctx, { action: 'concept', idempotencyKey: 'slow' })
    expect(first.ok).toBe(true)
    expect(first).toMatchObject({ ok: true, replayed: false, status: 'WAITING', cost: 2 })
    const again = await reserve(ctx, { action: 'concept', idempotencyKey: 'slow' })
    expect(again).toMatchObject({ ok: true, replayed: true, status: 'WAITING', cost: 2 })
    if (!first.ok || !again.ok) return
    expect(again.receiptId).toBe(first.receiptId)
    expect(await receipts(ctx.workspaceId)).toHaveLength(1)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 8, bonus: 0 })
  })

  it('CR-2 same key, different action -> key_conflict', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const first = await reserve(ctx, { action: 'concept', idempotencyKey: 'k' })
    expect(first.ok).toBe(true)
    expect(await reserve(ctx, { action: 'recolor', idempotencyKey: 'k' })).toEqual({ ok: false, error: 'key_conflict' })
    expect(await receipts(ctx.workspaceId)).toHaveLength(1)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 8, bonus: 0 })
  })

  it('CR-3 2 credits, 5 concurrent 1-credit reserves with different keys -> exactly 2 ok, 3 insufficient_credits, balance 0, never negative', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 2)
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => reserve(ctx, { action: 'recolor', idempotencyKey: `k${i}` })),
    )
    expect(results.filter((r) => r.ok)).toHaveLength(2)
    const failed = results.filter((r) => !r.ok)
    expect(failed).toHaveLength(3)
    for (const f of failed) expect(f).toMatchObject({ ok: false, error: 'insufficient_credits' })
    expect(await receipts(ctx.workspaceId)).toHaveLength(2)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 0, bonus: 0 })
  })

  it('CR-7 first reserve in a new month writes exactly one GRANT_MONTHLY, also under 10 concurrent calls; leftover monthly expired; bonus carried', async () => {
    at('2026-11-15T09:00:00Z')
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'BONUS', 5)
    const nov = await reserve(ctx, { action: 'recolor', idempotencyKey: 'nov' })
    expect(nov.ok).toBe(true)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 29, bonus: 5 }) // org allowance 30

    at('2026-12-01T00:00:05Z')
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => reserve(ctx, { action: 'recolor', idempotencyKey: `dec${i}` })),
    )
    expect(results.every((r) => r.ok)).toBe(true)
    const grants = await entries(ctx.workspaceId, 'GRANT_MONTHLY')
    expect(grants.map((g) => [g.grantKey, g.amount])).toEqual([
      [`monthly:${ctx.workspaceId}:2026-11`, 30],
      [`monthly:${ctx.workspaceId}:2026-12`, 30],
    ])
    const expires = await entries(ctx.workspaceId, 'EXPIRE')
    expect(expires.map((e) => [e.grantKey, e.bucket, e.amount])).toEqual([
      [`expire:${ctx.workspaceId}:2026-12`, 'MONTHLY', -29],
    ])
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 20, bonus: 5 })
  })

  it('CR-7 month boundary inside a burst: each month granted once, expiry never makes monthly negative (Review Focus 3)', async () => {
    at('2026-11-30T23:59:59Z')
    const ctx = await makeCtx('ORG', uid())
    const burst = (prefix: string, n: number) =>
      Promise.all(Array.from({ length: n }, (_, i) => reserve(ctx, { action: 'recolor', idempotencyKey: `${prefix}${i}` })))

    // 5 reservations at 23:59:59 stay outstanding (WAITING) across the boundary.
    expect((await burst('late', 5)).every((r) => r.ok)).toBe(true)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 25, bonus: 0 })

    at('2026-12-01T00:00:00Z')
    expect((await burst('early', 5)).every((r) => r.ok)).toBe(true)
    // A request from a server whose clock is still on 23:59:59 must not roll "back" to November.
    at('2026-11-30T23:59:59Z')
    expect((await burst('skew', 2)).every((r) => r.ok)).toBe(true)

    const grants = await entries(ctx.workspaceId, 'GRANT_MONTHLY')
    expect(grants.map((g) => g.grantKey)).toEqual([
      `monthly:${ctx.workspaceId}:2026-11`,
      `monthly:${ctx.workspaceId}:2026-12`,
    ])
    const expires = await entries(ctx.workspaceId, 'EXPIRE')
    expect(expires.map((e) => e.amount)).toEqual([-25])
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 23, bonus: 0 })
    // The expiry took exactly the leftover (25), so monthly went to 0 before the grant, never below.
    expect(await db.receipt.count({ where: { workspaceId: ctx.workspaceId, status: 'WAITING' } })).toBe(12)
    expect(await entries(ctx.workspaceId, 'RESERVE')).toHaveLength(12)
  })

  it('CR-7 ensureMonthRolled is safe to call twice in one month (second call plans nothing)', async () => {
    const ctx = await makeCtx('ORG', uid())
    for (let i = 0; i < 2; i++) {
      await db.$transaction(async (tx) => {
        await lockWorkspace(tx, ctx.workspaceId)
        await ensureMonthRolled(tx, ctx)
      }, TX_OPTIONS)
    }
    expect(await entries(ctx.workspaceId)).toHaveLength(1)
    const b = await db.$transaction((tx) => bucketBalances(tx, ctx.workspaceId), TX_OPTIONS)
    expect(b).toEqual({ monthly: 30, bonus: 0 })
  })

  it('CR-1 reserve waits for the workspace row lock held by another transaction, then succeeds', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    let locked!: () => void
    let release!: () => void
    const isLocked = new Promise<void>((r) => (locked = r))
    const released = new Promise<void>((r) => (release = r))
    // FOR NO KEY UPDATE conflicts with lockWorkspace's FOR UPDATE, so reserve() only blocks here
    // if it really calls lockWorkspace(). (The schema has no foreign keys, so no KEY SHARE locks.)
    const holder = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM ${qualifiedTable('Workspace')} WHERE id = ${ctx.workspaceId} FOR NO KEY UPDATE`
      locked()
      await released
    }, TX_OPTIONS)
    await isLocked

    let settled = false
    const pending = reserve(ctx, { action: 'recolor', idempotencyKey: 'blocked' }).finally(() => {
      settled = true
    })
    // Deterministic: wait until Postgres reports a backend blocked on a lock for the Workspace
    // FOR UPDATE (reserve's lockWorkspace). If reserve finishes first, it never took the lock.
    const blockedOnWorkspaceLock = async () => {
      const [row] = await db.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND query LIKE '%"Workspace"%FOR UPDATE%'`
      return row.n > 0
    }
    const deadline = performance.now() + 10_000 // Date is faked in this file
    let blocked = false
    while (!settled && performance.now() < deadline) {
      if ((blocked = await blockedOnWorkspaceLock())) break
      await new Promise((r) => setTimeout(r, 25))
    }
    expect(settled).toBe(false)
    expect(blocked).toBe(true)
    expect(await receipts(ctx.workspaceId)).toHaveLength(0)

    release()
    await holder
    expect(await pending).toMatchObject({ ok: true, replayed: false, status: 'WAITING', cost: 1 })
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 9, bonus: 0 })
  })

  it('lockWorkspace rejects an unknown workspace', async () => {
    await expect(
      db.$transaction((tx) => lockWorkspace(tx, 'no-such-workspace'), TX_OPTIONS),
    ).rejects.toThrow(/workspace not found/)
  })

  it('CR-8 welcome bonus once per user, personal only; org workspace never; second call grants nothing', async () => {
    const userId = uid()
    const personal = await makeCtx('PERSONAL', userId)
    const org = await makeCtx('ORG', userId)

    await reserve(personal, { action: 'recolor', idempotencyKey: 'a' })
    await reserve(personal, { action: 'recolor', idempotencyKey: 'b' })
    await reserve(org, { action: 'recolor', idempotencyKey: 'a' })

    const welcome = await db.creditEntry.findMany({ where: { kind: 'GRANT_WELCOME' } })
    expect(welcome.map((w) => [w.workspaceId, w.grantKey, w.amount])).toEqual([
      [personal.workspaceId, `welcome:${userId}`, 10],
    ])
    expect(await balances(personal.workspaceId)).toEqual({ monthly: 18, bonus: 10 })
    expect(await balances(org.workspaceId)).toEqual({ monthly: 29, bonus: 0 })
  })

  it('CR-9 charge spans monthly then bonus; RESERVE entries per bucket', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 3) // welcome (10 bonus) arrives on the first reserve
    const r1 = await reserve(ctx, { action: 'concept', idempotencyKey: '1' }) // 2 monthly
    const r2 = await reserve(ctx, { action: 'concept', idempotencyKey: '2' }) // 1 monthly + 1 bonus
    const r3 = await reserve(ctx, { action: 'concept', idempotencyKey: '3' }) // 2 bonus
    const parts = async (r: typeof r1) => {
      if (!r.ok) throw new Error('expected ok')
      const es = await db.creditEntry.findMany({ where: { receiptId: r.receiptId }, orderBy: { bucket: 'asc' } })
      return es.map((e) => [e.kind, e.bucket, e.amount, e.actorUserId])
    }
    expect(await parts(r1)).toEqual([['RESERVE', 'MONTHLY', -2, ctx.userId]])
    expect(await parts(r2)).toEqual([
      ['RESERVE', 'MONTHLY', -1, ctx.userId],
      ['RESERVE', 'BONUS', -1, ctx.userId],
    ])
    expect(await parts(r3)).toEqual([['RESERVE', 'BONUS', -2, ctx.userId]])
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 0, bonus: 7 })
  })

  it('CR-11 insufficient -> resetsAt = 1st of next month 00:00 UTC; no receipt, no ledger entry', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 1)
    const before = await entries(ctx.workspaceId)
    const r = await reserve(ctx, { action: 'concept', idempotencyKey: 'k' })
    expect(r).toEqual({ ok: false, error: 'insufficient_credits', resetsAt: new Date('2027-01-01T00:00:00Z') })
    expect(await receipts(ctx.workspaceId)).toHaveLength(0)
    expect(await entries(ctx.workspaceId)).toEqual(before)
  })

  it('CR-12 budget paused -> budget_paused, no receipt', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    budget.getBudgetStatus.mockImplementation(async () => ({ paused: true, usedPercent: 95 }))
    expect(await reserve(ctx, { action: 'concept', idempotencyKey: 'k' })).toEqual({ ok: false, error: 'budget_paused' })
    expect(await receipts(ctx.workspaceId)).toHaveLength(0)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 10, bonus: 0 })
  })

  it('CR-12 a retry of an existing receipt still replays while paused', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const first = await reserve(ctx, { action: 'concept', idempotencyKey: 'k' })
    expect(first.ok).toBe(true)
    budget.getBudgetStatus.mockImplementation(async () => ({ paused: true, usedPercent: 95 }))
    const again = await reserve(ctx, { action: 'concept', idempotencyKey: 'k' })
    expect(again).toMatchObject({ ok: true, replayed: true })
    if (!first.ok || !again.ok) return
    expect(again.receiptId).toBe(first.receiptId)
  })

  it('CR-13 charges only ctx.workspaceId; same key in workspace B creates a separate receipt', async () => {
    const a = await makeCtx('ORG', uid())
    const b = await makeCtx('ORG', uid())
    await grant(a.workspaceId, 'MONTHLY', 10)
    await grant(b.workspaceId, 'MONTHLY', 10)
    const ra = await reserve(a, { action: 'concept', idempotencyKey: 'same', projectId: 'p1' })
    const rb = await reserve(b, { action: 'recolor', idempotencyKey: 'same' })
    expect(ra).toMatchObject({ ok: true, replayed: false })
    expect(rb).toMatchObject({ ok: true, replayed: false })
    if (!ra.ok || !rb.ok) return
    expect(ra.receiptId).not.toBe(rb.receiptId)
    const recA = await db.receipt.findUniqueOrThrow({ where: { id: ra.receiptId } })
    expect(recA).toMatchObject({ workspaceId: a.workspaceId, actorUserId: a.userId, projectId: 'p1', cost: 2, action: 'CONCEPT', status: 'WAITING' })
    expect(await balances(a.workspaceId)).toEqual({ monthly: 8, bonus: 0 })
    expect(await balances(b.workspaceId)).toEqual({ monthly: 9, bonus: 0 })
  })

  it("CR-10 reserve('headline') -> unknown_action, no writes", async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    expect(await reserve(ctx, { action: 'headline', idempotencyKey: 'k' })).toEqual({ ok: false, error: 'unknown_action' })
    expect(await reserve(ctx, { action: 'toString', idempotencyKey: 'k2' })).toEqual({ ok: false, error: 'unknown_action' })
    expect(budget.getBudgetStatus).not.toHaveBeenCalled()
    expect(await receipts(ctx.workspaceId)).toHaveLength(0)
    expect(await entries(ctx.workspaceId)).toHaveLength(0)
  })

  it('CR-3 an empty or over-long idempotency key is rejected before any DB access', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    expect(await reserve(ctx, { action: 'recolor', idempotencyKey: '' })).toEqual({ ok: false, error: 'invalid_key' })
    expect(await reserve(ctx, { action: 'recolor', idempotencyKey: 'k'.repeat(201) })).toEqual({ ok: false, error: 'invalid_key' })
    expect(await db.receipt.count({ where: { workspaceId: ctx.workspaceId } })).toBe(0)
    const ok = await reserve(ctx, { action: 'recolor', idempotencyKey: 'k'.repeat(200) })
    expect(ok.ok).toBe(true)
  })
})
