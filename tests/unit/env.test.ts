import { describe, it, expect } from 'vitest'
import { parseEnv, EnvError } from '@/lib/env-schema'

describe('env', () => {
  it('WS-11 names every missing required var, never values', () => {
    const fn = () => parseEnv({ DATABASE_URL: 'postgres://secret-value', CLERK_SECRET_KEY: '' })
    expect(fn).toThrow(EnvError)
    try { fn() } catch (e) {
      const msg = (e as Error).message
      expect(msg).toContain('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY')
      expect(msg).toContain('CLERK_SECRET_KEY')          // empty string counts as missing
      expect(msg).not.toContain('DATABASE_URL')          // present, so not listed
      expect(msg).not.toContain('secret-value')
    }
  })
  it('WS-11 returns typed values when all are present', () => {
    const env = parseEnv({ DATABASE_URL: 'x', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk', CLERK_SECRET_KEY: 'sk' })
    expect(env.CLERK_SECRET_KEY).toBe('sk')
  })
  const base = { DATABASE_URL: 'x', NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk', CLERK_SECRET_KEY: 'sk' }
  it('CR-17 RECEIPT_STUCK_MINUTES must be >= 1', () => {
    expect(() => parseEnv({ ...base, RECEIPT_STUCK_MINUTES: '0' })).toThrow('RECEIPT_STUCK_MINUTES')
    expect(parseEnv({ ...base, RECEIPT_STUCK_MINUTES: '1' }).RECEIPT_STUCK_MINUTES).toBe('1')
  })
  it('CR-17 CLOUDINARY_BUDGET_PAUSE_PERCENT must be 1..100', () => {
    expect(() => parseEnv({ ...base, CLOUDINARY_BUDGET_PAUSE_PERCENT: '0' })).toThrow('CLOUDINARY_BUDGET_PAUSE_PERCENT')
    expect(() => parseEnv({ ...base, CLOUDINARY_BUDGET_PAUSE_PERCENT: '101' })).toThrow('CLOUDINARY_BUDGET_PAUSE_PERCENT')
    expect(parseEnv({ ...base, CLOUDINARY_BUDGET_PAUSE_PERCENT: '100' }).CLOUDINARY_BUDGET_PAUSE_PERCENT).toBe('100')
    expect(parseEnv({ ...base, CLOUDINARY_BUDGET_PAUSE_PERCENT: '1' }).CLOUDINARY_BUDGET_PAUSE_PERCENT).toBe('1')
  })
  it('PR-6 UPLOADS_PER_USER_PER_DAY must be a positive integer', () => {
    expect(() => parseEnv({ ...base, UPLOADS_PER_USER_PER_DAY: '0' })).toThrow('UPLOADS_PER_USER_PER_DAY')
    expect(() => parseEnv({ ...base, UPLOADS_PER_USER_PER_DAY: 'abc' })).toThrow('UPLOADS_PER_USER_PER_DAY')
    expect(parseEnv({ ...base, UPLOADS_PER_USER_PER_DAY: '20' }).UPLOADS_PER_USER_PER_DAY).toBe('20')
  })
  it('PR-2 fake providers flag is refused in production, accepted otherwise', () => {
    const prod = { ...base, CRON_SECRET: 'c', VERCEL_ENV: 'production', CLOUDINARY_URL: 'cloudinary://k:s@c' }
    expect(() => parseEnv({ ...prod, ADMUVO_FAKE_PROVIDERS: '1' })).toThrow('ADMUVO_FAKE_PROVIDERS')
    expect(parseEnv({ ...base, VERCEL_ENV: 'preview', ADMUVO_FAKE_PROVIDERS: '1' }).ADMUVO_FAKE_PROVIDERS).toBe('1')
    expect(parseEnv({ ...prod }).ADMUVO_FAKE_PROVIDERS).toBeUndefined()
    expect(() => parseEnv({ ...base, ADMUVO_FAKE_PROVIDERS: '0' })).toThrow('ADMUVO_FAKE_PROVIDERS')
  })
  it('PR-2 CLOUDINARY_URL is required in production when the fake providers are off', () => {
    const prod = { ...base, CRON_SECRET: 'c', VERCEL_ENV: 'production' }
    expect(() => parseEnv(prod)).toThrow('CLOUDINARY_URL')
    expect(() => parseEnv({ ...prod, CLOUDINARY_URL: '' })).toThrow('CLOUDINARY_URL')
    expect(parseEnv({ ...prod, CLOUDINARY_URL: 'cloudinary://k:s@c' }).CLOUDINARY_URL).toBe('cloudinary://k:s@c')
    // Not production: optional.
    expect(parseEnv({ ...base, VERCEL_ENV: 'preview' }).CLOUDINARY_URL).toBeUndefined()
    expect(parseEnv(base).CLOUDINARY_URL).toBeUndefined()
  })
  it('PR-2 accepts the public Cloudinary vars', () => {
    const e = parseEnv({ ...base, NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: 'c', NEXT_PUBLIC_CLOUDINARY_API_KEY: 'k' })
    expect(e.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME).toBe('c')
  })
})
