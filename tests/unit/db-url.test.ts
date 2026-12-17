import { describe, it, expect } from 'vitest'
import { withSchema } from '@/lib/db-url'

const base = 'postgresql://user:pw@host.example.com/neondb?sslmode=require'

describe('withSchema', () => {
  it('selects the schema and keeps every other part of the URL', () => {
    const out = new URL(withSchema(base, 'test'))
    expect(out.searchParams.get('schema')).toBe('test')
    expect(out.searchParams.get('sslmode')).toBe('require')
    expect(out.username).toBe('user')
    expect(out.password).toBe('pw')
    expect(out.host).toBe('host.example.com')
    expect(out.pathname).toBe('/neondb')
  })

  it('replaces an existing schema parameter', () => {
    const out = new URL(withSchema(`${base}&schema=public`, 'test'))
    expect(out.searchParams.getAll('schema')).toEqual(['test'])
  })

  it('throws on an empty schema name', () => {
    expect(() => withSchema(base, '')).toThrow()
    expect(() => withSchema(base, '  ')).toThrow()
  })
})
