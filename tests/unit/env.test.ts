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
})
