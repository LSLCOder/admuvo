import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.ADMUVO_FAKE_PROVIDERS = '1'
})

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
vi.mock('@/lib/credits/budget', () => ({
  getBudgetStatus: vi.fn(async () => ({ paused: false, usedPercent: 10 })),
  resetBudgetCacheForTests: vi.fn(),
}))
// `env` is parsed once at import. Keep the real parsed env, but read CRON_SECRET live from
// process.env so each test can set it with vi.stubEnv.
vi.mock('@/lib/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/env')>()
  return {
    env: new Proxy(actual.env, {
      get: (target, key) => (key === 'CRON_SECRET' ? process.env.CRON_SECRET : Reflect.get(target, key)),
    }),
  }
})

import { db } from '@/lib/db'
import { reserve } from '@/lib/credits/reserve'
import { GET } from '@/app/api/cron/daily/route'
import { resetDb } from '../setup/db'
import { grant, makeCtx, uid } from './helpers/credits'
import { fakeCloudinary } from '@/lib/cloudinary/fake'

const SECRET = 'test-cron-secret-0123456789'

beforeEach(async () => {
  await resetDb()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-17T03:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

/** Two workspaces, each with one receipt stuck for an hour. Returns their ids. */
async function stuckReceipts(): Promise<string[]> {
  const ids: string[] = []
  for (let i = 0; i < 2; i++) {
    const ctx = await makeCtx('ORG', uid())
    await grant(ctx.workspaceId, 'MONTHLY', 10)
    const r = await reserve(ctx, { action: 'concept', idempotencyKey: 'k' })
    if (!r.ok) throw new Error('expected ok')
    await db.receipt.update({ where: { id: r.receiptId }, data: { createdAt: new Date('2026-12-17T02:00:00Z') } })
    ids.push(r.receiptId)
  }
  return ids
}

const call = (authorization?: string) =>
  GET(new Request('http://localhost/api/cron/daily', { headers: authorization ? { authorization } : {} }))

const waiting = () => db.receipt.count({ where: { status: 'WAITING' } })

describe('GET /api/cron/daily', () => {
  it('CR-15 without the header -> 401 and nothing swept', async () => {
    vi.stubEnv('CRON_SECRET', SECRET)
    await stuckReceipts()
    const res = await call()
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized' })
    expect(await waiting()).toBe(2)
  })

  it('CR-15 wrong secret (same length, different length, not Bearer) -> 401 and nothing swept', async () => {
    vi.stubEnv('CRON_SECRET', SECRET)
    await stuckReceipts()
    const wrongSameLength = SECRET.slice(0, -1) + 'X'
    for (const header of [`Bearer ${wrongSameLength}`, 'Bearer short', SECRET, `Basic ${SECRET}`]) {
      const res = await call(header)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'unauthorized' })
    }
    expect(await waiting()).toBe(2)
  })

  it('CR-15 CRON_SECRET not configured -> 401 (fails closed), even for "Bearer undefined" or "Bearer "', async () => {
    vi.stubEnv('CRON_SECRET', undefined)
    await stuckReceipts()
    for (const header of [undefined, 'Bearer undefined', 'Bearer ']) {
      const res = await call(header)
      expect(res.status).toBe(401)
    }
    vi.stubEnv('CRON_SECRET', '')
    expect((await call('Bearer ')).status).toBe(401)
    expect(await waiting()).toBe(2)
  })

  it('CR-15 right secret -> sweeps stuck receipts across workspaces', async () => {
    vi.stubEnv('CRON_SECRET', SECRET)
    const ids = await stuckReceipts()
    const res = await call(`Bearer ${SECRET}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ swept: 2, cleaned: 0 })
    for (const id of ids) {
      expect(await db.receipt.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'FAILED', failureReason: 'timeout' })
    }
    expect(await db.creditEntry.count({ where: { kind: 'REFUND' } })).toBe(2)
  })

  it('PR-10 cron runs asset cleanup and a cleanup failure never makes it throw', async () => {
    vi.stubEnv('CRON_SECRET', SECRET)
    fakeCloudinary.reset()
    // Older than the 2 h grace period (fake now is 03:00).
    const createdAt = new Date('2026-12-17T00:00:00Z')
    await db.assetCleanup.createMany({ data: [{ prefix: 'admuvo/w/a/', createdAt }, { prefix: 'admuvo/w/b/', createdAt }] })
    fakeCloudinary.failNext('deletePrefix')
    const res = await call(`Bearer ${SECRET}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ swept: 0, cleaned: 1 })
    expect(await db.assetCleanup.count()).toBe(1)
  })

  it('PR-10 the route allows up to 300 s', async () => {
    const route = await import('@/app/api/cron/daily/route')
    expect(route.maxDuration).toBe(300)
  })
})
