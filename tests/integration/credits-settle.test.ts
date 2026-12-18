import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
vi.mock('@/lib/credits/budget', () => ({
  getBudgetStatus: vi.fn(async () => ({ paused: false, usedPercent: 10 })),
  resetBudgetCacheForTests: vi.fn(),
}))

import { db } from '@/lib/db'
import { reserve } from '@/lib/credits/reserve'
import { settle } from '@/lib/credits/settle'
import { sweepStuck } from '@/lib/credits/sweep'
import { ensureMonthRolled, ensureMonthRolledFor, lockWorkspace } from '@/lib/credits/ledger'
import { TX_OPTIONS } from '@/lib/credits/types'
import type { AuthContext } from '@/lib/auth/types'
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

async function charge(ctx: AuthContext, action: string, key: string): Promise<string> {
  const r = await reserve(ctx, { action, idempotencyKey: key })
  if (!r.ok) throw new Error(`reserve failed: ${r.error}`)
  return r.receiptId
}
const refunds = (receiptId: string) =>
  db.creditEntry.findMany({ where: { receiptId, kind: 'REFUND' }, orderBy: { bucket: 'asc' } })
const receipt = (id: string) => db.receipt.findUniqueOrThrow({ where: { id } })
/** Moves a receipt's createdAt (Receipt rows may be updated; only CreditEntry is append-only). */
const createdAt = (id: string, iso: string) => db.receipt.update({ where: { id }, data: { createdAt: new Date(iso) } })

describe('settle()', () => {
  it('CR-4 settle(failed) restores exactly the reserved credits to the same buckets', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 1)
    await grant(ctx.workspaceId, 'BONUS', 5)
    const id = await charge(ctx, 'concept', 'k') // 1 monthly + 1 bonus
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 0, bonus: 4 })

    expect(await settle(id, 'failed', 'provider_error')).toEqual({ changed: true, status: 'FAILED' })

    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 1, bonus: 5 })
    const rs = await refunds(id)
    expect(rs.map((r) => [r.workspaceId, r.kind, r.bucket, r.amount, r.actorUserId])).toEqual([
      [ctx.workspaceId, 'REFUND', 'MONTHLY', 1, null],
      [ctx.workspaceId, 'REFUND', 'BONUS', 1, null],
    ])
    expect(await receipt(id)).toMatchObject({ status: 'FAILED', failureReason: 'provider_error', settledAt: new Date('2026-12-17T12:00:00Z') })
  })

  it('CR-4 calling settle(failed) again refunds once', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const id = await charge(ctx, 'concept', 'k')
    expect(await settle(id, 'failed')).toEqual({ changed: true, status: 'FAILED' })
    expect(await settle(id, 'failed')).toEqual({ changed: false, status: 'FAILED' })
    expect(await refunds(id)).toHaveLength(1)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 10, bonus: 0 })
    expect((await receipt(id)).failureReason).toBeNull()
  })

  it('CR-4 five concurrent settle(failed) calls refund once', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 1)
    await grant(ctx.workspaceId, 'BONUS', 5)
    const id = await charge(ctx, 'concept', 'k')
    const results = await Promise.all(Array.from({ length: 5 }, () => settle(id, 'failed', 'boom')))
    expect(results.filter((r) => r.changed)).toHaveLength(1)
    for (const r of results) expect(r.status).toBe('FAILED')
    expect(await refunds(id)).toHaveLength(2) // one per bucket
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 1, bonus: 5 })
  })

  it('CR-5 settle(done) then settle(failed) -> second call changes nothing, no refund', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const id = await charge(ctx, 'background', 'k')
    expect(await settle(id, 'done')).toEqual({ changed: true, status: 'DONE' })
    expect(await settle(id, 'failed', 'late')).toEqual({ changed: false, status: 'DONE' })
    expect(await refunds(id)).toHaveLength(0)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 8, bonus: 0 })
    expect(await receipt(id)).toMatchObject({ status: 'DONE', failureReason: null })
  })

  it('CR-5 settle(failed) then settle(done) -> second call changes nothing, no charge', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const id = await charge(ctx, 'background', 'k')
    expect(await settle(id, 'failed', 'x')).toEqual({ changed: true, status: 'FAILED' })
    expect(await settle(id, 'done')).toEqual({ changed: false, status: 'FAILED' })
    expect(await refunds(id)).toHaveLength(1)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 10, bonus: 0 })
    expect(await receipt(id)).toMatchObject({ status: 'FAILED', failureReason: 'x' })
  })

  it('settle() of an unknown receipt throws', async () => {
    await expect(settle('no-such-receipt', 'done')).rejects.toThrow(/receipt not found/)
  })

  it('Review Focus 4: refund of a December charge after the January rollover counts as January monthly, never above allowance + bonus + refunds', async () => {
    at('2026-12-20T10:00:00Z')
    const ctx = await makeCtx('ORG', uid())
    const id = await charge(ctx, 'concept', 'dec') // December grant 30, reserve 2
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 28, bonus: 0 })

    at('2027-01-02T08:00:00Z')
    await db.$transaction(async (tx) => {
      await lockWorkspace(tx, ctx.workspaceId)
      await ensureMonthRolled(tx, ctx) // expires the 28 leftover, grants January's 30
    }, TX_OPTIONS)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 30, bonus: 0 })

    expect(await settle(id, 'failed', 'late failure')).toEqual({ changed: true, status: 'FAILED' })
    const b = await balances(ctx.workspaceId)
    expect(b).toEqual({ monthly: 30 + 2, bonus: 0 }) // January allowance + refund, nothing resurrected
    const refunded = (await refunds(id)).reduce((s, r) => s + r.amount, 0)
    expect(b.monthly + b.bonus).toBeLessThanOrEqual(30 + 0 + refunded)
  })
})

describe('refund across the month boundary (Review Focus 4)', () => {
  const kinds = (workspaceId: string, kind: 'GRANT_MONTHLY' | 'GRANT_WELCOME' | 'EXPIRE') =>
    db.creditEntry.findMany({ where: { workspaceId, kind }, orderBy: { grantKey: 'asc' } })

  /** Asserts the January rollover happened once, before the refund, and the refund sits in MONTHLY. */
  async function expectJanuaryWithRefund(ws: string, receiptId: string, allowance: number, decLeftover: number) {
    expect((await kinds(ws, 'GRANT_MONTHLY')).map((g) => [g.grantKey, g.amount])).toEqual([
      [`monthly:${ws}:2026-12`, allowance],
      [`monthly:${ws}:2027-01`, allowance],
    ])
    expect((await kinds(ws, 'EXPIRE')).map((e) => [e.grantKey, e.bucket, e.amount])).toEqual([
      [`expire:${ws}:2027-01`, 'MONTHLY', -decLeftover],
    ])
    const rs = await refunds(receiptId)
    expect(rs.map((r) => [r.bucket, r.amount])).toEqual([['MONTHLY', 2]])
  }

  it('Review Focus 4: settle(failed) on 1 January before any January activity rolls the month first; refund = January monthly', async () => {
    at('2026-12-20T10:00:00Z')
    const ctx = await makeCtx('ORG', uid())
    const id = await charge(ctx, 'concept', 'dec') // December grant 30, reserve 2
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 28, bonus: 0 })

    at('2027-01-01T00:00:30Z')
    expect(await settle(id, 'failed', 'late failure')).toEqual({ changed: true, status: 'FAILED' })
    await expectJanuaryWithRefund(ctx.workspaceId, id, 30, 28)
    const b = await balances(ctx.workspaceId)
    expect(b).toEqual({ monthly: 30 + 2, bonus: 0 }) // January allowance + refund
    expect(b.monthly + b.bonus).toBeLessThanOrEqual(30 + 0 + 2)

    // Next January charge: no second grant or expiry, the refund is still there.
    expect((await reserve(ctx, { action: 'recolor', idempotencyKey: 'jan' })).ok).toBe(true)
    await expectJanuaryWithRefund(ctx.workspaceId, id, 30, 28)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 31, bonus: 0 })
  })

  it('Review Focus 4: the sweeper on 1 January refunds a stuck December receipt into January monthly', async () => {
    at('2026-12-31T23:50:00Z')
    const ctx = await makeCtx('ORG', uid())
    const id = await charge(ctx, 'concept', 'dec')
    await createdAt(id, '2026-12-31T23:50:00Z')

    at('2027-01-01T00:00:30Z')
    expect(await sweepStuck()).toBe(1)
    expect(await receipt(id)).toMatchObject({ status: 'FAILED', failureReason: 'timeout' })
    await expectJanuaryWithRefund(ctx.workspaceId, id, 30, 28)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 32, bonus: 0 })

    expect((await reserve(ctx, { action: 'recolor', idempotencyKey: 'jan' })).ok).toBe(true)
    await expectJanuaryWithRefund(ctx.workspaceId, id, 30, 28)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 31, bonus: 0 })
  })

  it('Review Focus 4: personal workspace refund on 1 January rolls the month without a second welcome bonus', async () => {
    at('2026-12-20T10:00:00Z')
    const ctx = await makeCtx('PERSONAL', uid())
    const id = await charge(ctx, 'concept', 'dec') // December grant 20 + welcome 10, reserve 2 monthly
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 18, bonus: 10 })

    at('2027-01-01T00:00:30Z')
    expect(await settle(id, 'failed')).toEqual({ changed: true, status: 'FAILED' })
    await expectJanuaryWithRefund(ctx.workspaceId, id, 20, 18)
    expect((await kinds(ctx.workspaceId, 'GRANT_WELCOME')).map((w) => w.grantKey)).toEqual([`welcome:${ctx.userId}`])
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 22, bonus: 10 })
  })

  it('Review Focus 4: settle(done) in January writes no rollover', async () => {
    at('2026-12-20T10:00:00Z')
    const ctx = await makeCtx('ORG', uid())
    const id = await charge(ctx, 'concept', 'dec')
    at('2027-01-01T00:00:30Z')
    expect(await settle(id, 'done')).toEqual({ changed: true, status: 'DONE' })
    expect(await kinds(ctx.workspaceId, 'GRANT_MONTHLY')).toHaveLength(1)
    expect(await kinds(ctx.workspaceId, 'EXPIRE')).toHaveLength(0)
  })
})

it('ensureMonthRolledFor rejects a PERSONAL workspace row without clerkUserId', async () => {
  const ws = await db.workspace.create({ data: { kind: 'PERSONAL' } })
  await expect(
    db.$transaction(async (tx) => {
      await lockWorkspace(tx, ws.id)
      await ensureMonthRolledFor(tx, ws.id)
    }, TX_OPTIONS),
  ).rejects.toThrow(/personal workspace without clerkUserId/)
})

describe('sweepStuck()', () => {
  it('CR-6 WAITING older than 5 min -> FAILED timeout + refund; younger untouched', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const old = await charge(ctx, 'concept', 'old')
    const young = await charge(ctx, 'recolor', 'young')
    const done = await charge(ctx, 'recolor', 'done')
    await createdAt(old, '2026-12-17T11:54:59Z') // 5 min 1 s ago
    await createdAt(young, '2026-12-17T11:55:30Z') // 4 min 30 s ago
    await createdAt(done, '2026-12-17T11:00:00Z')
    await settle(done, 'done')
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 6, bonus: 0 })

    expect(await sweepStuck()).toBe(1)

    expect(await receipt(old)).toMatchObject({ status: 'FAILED', failureReason: 'timeout' })
    expect(await receipt(young)).toMatchObject({ status: 'WAITING', settledAt: null })
    expect(await receipt(done)).toMatchObject({ status: 'DONE' })
    expect(await refunds(old)).toHaveLength(1)
    expect(await balances(ctx.workspaceId)).toEqual({ monthly: 8, bonus: 0 })
    expect(await sweepStuck()).toBe(0)
  })

  it('CR-6 sweepStuck({ workspaceId }) only touches that workspace', async () => {
    const a = await makeCtx('ORG', uid())
    const b = await makeCtx('ORG', uid())
    await grant(a.workspaceId, 'MONTHLY', 10)
    await grant(b.workspaceId, 'MONTHLY', 10)
    const ra = await charge(a, 'concept', 'k')
    const rb = await charge(b, 'concept', 'k')
    await createdAt(ra, '2026-12-17T11:00:00Z')
    await createdAt(rb, '2026-12-17T11:00:00Z')

    expect(await sweepStuck({ workspaceId: a.workspaceId })).toBe(1)
    expect((await receipt(ra)).status).toBe('FAILED')
    expect((await receipt(rb)).status).toBe('WAITING')
  })

  it('CR-6 a receipt exactly stuckMinutes (5:00) old is not swept (strict <)', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const id = await charge(ctx, 'concept', 'edge')
    await createdAt(id, '2026-12-17T11:55:00Z') // now is 12:00:00
    expect(await sweepStuck()).toBe(0)
    expect((await receipt(id)).status).toBe('WAITING')
    await createdAt(id, '2026-12-17T11:54:59.999Z')
    expect(await sweepStuck()).toBe(1)
  })

  it('CR-6 one receipt whose settle throws does not stop the sweep; the others are swept, error logged with id + code only', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const poison = await charge(ctx, 'concept', 'poison')
    const thrower = await charge(ctx, 'recolor', 'thrower')
    const ok = await charge(ctx, 'recolor', 'ok')
    await createdAt(poison, '2026-12-17T11:00:00Z') // oldest: swept first
    await createdAt(thrower, '2026-12-17T11:01:00Z')
    await createdAt(ok, '2026-12-17T11:02:00Z')
    // A pre-existing REFUND makes settle(poison) hit the (receiptId, kind, bucket) unique: P2002.
    await db.creditEntry.create({
      data: { workspaceId: ctx.workspaceId, kind: 'REFUND', bucket: 'MONTHLY', amount: 0, receiptId: poison },
    })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    // The second settle (thrower) fails with a plain Error that has no code.
    const realTx = db.$transaction.bind(db)
    let calls = 0
    const tx = vi.spyOn(db, '$transaction').mockImplementation(((...args: Parameters<typeof db.$transaction>) => {
      calls++
      if (calls === 2) return Promise.reject(new Error('connection reset'))
      return (realTx as (...a: unknown[]) => unknown)(...args)
    }) as typeof db.$transaction)
    let logged: unknown[][]
    try {
      expect(await sweepStuck()).toBe(1)
    } finally {
      logged = [...errors.mock.calls]
      tx.mockRestore()
      errors.mockRestore()
    }
    expect(logged).toEqual([
      ['credits: sweep failed for receipt', poison, 'P2002'],
      ['credits: sweep failed for receipt', thrower, 'unknown'],
    ])
    expect((await receipt(poison)).status).toBe('WAITING') // its transaction rolled back
    expect((await receipt(thrower)).status).toBe('WAITING')
    expect(await receipt(ok)).toMatchObject({ status: 'FAILED', failureReason: 'timeout' })
  })

  it('CR-6 sweep racing settle(done) and settle(failed) concurrently -> one final status, <= 1 refund (Review Focus 2)', async () => {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 1)
    await grant(ctx.workspaceId, 'BONUS', 20) // first round spans both buckets
    for (let round = 0; round < 5; round++) {
      const id = await charge(ctx, 'concept', `race-${round}`)
      await createdAt(id, '2026-12-17T11:00:00Z')
      const before = await balances(ctx.workspaceId)

      const [swept, done, failed] = await Promise.all([
        sweepStuck({ workspaceId: ctx.workspaceId }),
        settle(id, 'done'),
        settle(id, 'failed', 'provider_error'),
      ])

      expect(swept + Number(done.changed) + Number(failed.changed)).toBe(1)
      const final = await receipt(id)
      expect(['DONE', 'FAILED']).toContain(final.status)
      expect(done.status).toBe(final.status)
      expect(failed.status).toBe(final.status)
      const rs = await refunds(id)
      const reserved = await db.creditEntry.findMany({ where: { receiptId: id, kind: 'RESERVE' } })
      if (final.status === 'DONE') {
        expect(rs).toHaveLength(0)
        expect(await balances(ctx.workspaceId)).toEqual(before)
      } else {
        expect(rs).toHaveLength(reserved.length) // exactly one refund per reserved bucket
        expect(final.failureReason).toBe(swept === 1 ? 'timeout' : 'provider_error')
        const after = await balances(ctx.workspaceId)
        expect(after.monthly + after.bonus).toBe(before.monthly + before.bonus + 2)
      }
    }
  })

  it('CR-6 settle with a different expectedWorkspaceId throws "receipt not found" and writes nothing', async () => {
    const ctx = await makeCtx('ORG', uid())
    const other = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const id = await charge(ctx, 'recolor', 'xw')
    await expect(settle(id, 'failed', 'x', { expectedWorkspaceId: other.workspaceId })).rejects.toThrow('receipt not found')
    expect((await receipt(id)).status).toBe('WAITING')
    expect(await refunds(id)).toHaveLength(0)
    expect((await settle(id, 'done', undefined, { expectedWorkspaceId: ctx.workspaceId })).changed).toBe(true)
  })
})
