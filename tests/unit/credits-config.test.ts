import { describe, it, expect } from 'vitest'
import { parseEnv, EnvError } from '@/lib/env-schema'
import { creditsConfigFrom } from '@/lib/credits/config'

const base = { DATABASE_URL: 'x', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk', CLERK_SECRET_KEY: 'sk' }

function errorOf(source: Record<string, string | undefined>): string {
  try { parseEnv(source) } catch (e) {
    expect(e).toBeInstanceOf(EnvError)
    return (e as Error).message
  }
  throw new Error('expected parseEnv to throw')
}

describe('credits config', () => {
  it('CR-17 defaults apply when vars are unset', () => {
    expect(creditsConfigFrom(parseEnv(base))).toEqual({
      personalMonthly: 20, orgMonthly: 30, welcomeBonus: 10, pausePercent: 90, stuckMinutes: 5,
    })
  })
  it('CR-17 values read from env', () => {
    const cfg = creditsConfigFrom(parseEnv({
      ...base,
      CREDITS_PERSONAL_MONTHLY: '7', CREDITS_ORG_MONTHLY: '45', CREDITS_WELCOME_BONUS: '0',
      CLOUDINARY_BUDGET_PAUSE_PERCENT: '100', RECEIPT_STUCK_MINUTES: '12',
    }))
    expect(cfg).toEqual({ personalMonthly: 7, orgMonthly: 45, welcomeBonus: 0, pausePercent: 100, stuckMinutes: 12 })
  })
  it('CR-17 non-numeric or negative fails naming the variable', () => {
    for (const [name, value] of [
      ['CREDITS_PERSONAL_MONTHLY', 'abc'],
      ['CREDITS_ORG_MONTHLY', '-1'],
      ['CLOUDINARY_BUDGET_PAUSE_PERCENT', '101'],
    ] as const) {
      const msg = errorOf({ ...base, [name]: value })
      expect(msg).toContain(name)
      expect(msg).not.toContain(value)
    }
  })
  it('CR-17 CRON_SECRET required only when VERCEL_ENV=production', () => {
    expect(() => parseEnv(base)).not.toThrow()
    expect(() => parseEnv({ ...base, VERCEL_ENV: 'preview' })).not.toThrow()
    expect(errorOf({ ...base, VERCEL_ENV: 'production' })).toContain('CRON_SECRET')
    expect(errorOf({ ...base, VERCEL_ENV: 'production', CRON_SECRET: '' })).toContain('CRON_SECRET')
    expect(() => parseEnv({ ...base, VERCEL_ENV: 'production', CRON_SECRET: 's', CLOUDINARY_URL: 'cloudinary://k:s@c' })).not.toThrow()
  })
})
