import { afterEach, describe, expect, it, vi } from 'vitest'
import { monthKey, resetsAt, rolloverPlan, splitCharge } from '@/lib/credits/math'
import { now } from '@/lib/credits/clock'

const base = {
  workspaceId: 'ws1',
  clerkUserId: 'user_1',
  allowance: 20,
  welcome: { due: false, amount: 10 },
}

describe('clock', () => {
  afterEach(() => vi.useRealTimers())
  it('CR-9 now() returns the current (fakeable) time', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T10:00:00Z'))
    expect(now().toISOString()).toBe('2026-12-17T10:00:00.000Z')
  })
})

describe('monthKey / resetsAt', () => {
  it('CR-9 monthKey is UTC YYYY-MM', () => {
    expect(monthKey(new Date('2026-12-31T23:59:59.999Z'))).toBe('2026-12')
    expect(monthKey(new Date('2026-01-05T00:00:00Z'))).toBe('2026-01')
  })
  it('CR-9 resetsAt Dec 31 23:59:59.999 -> Jan 1 next year', () => {
    expect(resetsAt(new Date('2026-12-31T23:59:59.999Z')).toISOString()).toBe('2027-01-01T00:00:00.000Z')
    expect(resetsAt(new Date('2026-03-10T12:00:00Z')).toISOString()).toBe('2026-04-01T00:00:00.000Z')
  })
})

describe('splitCharge', () => {
  it('CR-11 spends monthly first', () => {
    expect(splitCharge({ monthly: 5, bonus: 5 }, 2)).toEqual({ monthly: 2, bonus: 0 })
  })
  it('CR-11 spans both buckets', () => {
    expect(splitCharge({ monthly: 1, bonus: 5 }, 2)).toEqual({ monthly: 1, bonus: 1 })
  })
  it('CR-11 returns null when insufficient', () => {
    expect(splitCharge({ monthly: 1, bonus: 0 }, 2)).toBeNull()
  })
  it('CR-11 negative monthly is not spendable', () => {
    expect(splitCharge({ monthly: -2, bonus: 3 }, 2)).toEqual({ monthly: 0, bonus: 2 })
    expect(splitCharge({ monthly: -2, bonus: 1 }, 2)).toBeNull()
  })
})

describe('rolloverPlan', () => {
  it('CR-7 first-ever month: grant only, no expiry', () => {
    expect(
      rolloverPlan({ ...base, b: { monthly: 0, bonus: 0 }, lastGrantMonth: null, currentMonth: '2026-12' }),
    ).toEqual([{ kind: 'GRANT_MONTHLY', bucket: 'MONTHLY', amount: 20, grantKey: 'monthly:ws1:2026-12' }])
  })
  it('CR-7 new month with leftover 7: EXPIRE -7 then GRANT', () => {
    expect(
      rolloverPlan({ ...base, b: { monthly: 7, bonus: 4 }, lastGrantMonth: '2026-11', currentMonth: '2026-12' }),
    ).toEqual([
      { kind: 'EXPIRE', bucket: 'MONTHLY', amount: -7, grantKey: 'expire:ws1:2026-12' },
      { kind: 'GRANT_MONTHLY', bucket: 'MONTHLY', amount: 20, grantKey: 'monthly:ws1:2026-12' },
    ])
  })
  it('CR-7 same month: nothing', () => {
    expect(
      rolloverPlan({ ...base, b: { monthly: 7, bonus: 0 }, lastGrantMonth: '2026-12', currentMonth: '2026-12' }),
    ).toEqual([])
  })
  it('CR-7 zero or negative monthly: no EXPIRE', () => {
    for (const monthly of [0, -3]) {
      const plan = rolloverPlan({ ...base, b: { monthly, bonus: 0 }, lastGrantMonth: '2026-11', currentMonth: '2026-12' })
      expect(plan.map((p) => p.kind)).toEqual(['GRANT_MONTHLY'])
    }
  })
  it('CR-7 welcome due on a new month: after the monthly grant, on BONUS', () => {
    const plan = rolloverPlan({
      ...base,
      welcome: { due: true, amount: 10 },
      b: { monthly: 0, bonus: 0 },
      lastGrantMonth: null,
      currentMonth: '2026-12',
    })
    expect(plan.map((p) => p.kind)).toEqual(['GRANT_MONTHLY', 'GRANT_WELCOME'])
    expect(plan[1]).toEqual({ kind: 'GRANT_WELCOME', bucket: 'BONUS', amount: 10, grantKey: 'welcome:user_1' })
  })
  it('CR-7 welcome due in an already-granted month: only the welcome', () => {
    expect(
      rolloverPlan({
        ...base,
        welcome: { due: true, amount: 10 },
        b: { monthly: 5, bonus: 0 },
        lastGrantMonth: '2026-12',
        currentMonth: '2026-12',
      }),
    ).toEqual([{ kind: 'GRANT_WELCOME', bucket: 'BONUS', amount: 10, grantKey: 'welcome:user_1' }])
  })
})
