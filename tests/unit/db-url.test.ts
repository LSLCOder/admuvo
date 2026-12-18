import { describe, it, expect } from 'vitest'
import { withSchema, toDirectUrl } from '@/lib/db-url'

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

describe('toDirectUrl', () => {
  it('drops -pooler from the first host label and keeps everything else', () => {
    const out = new URL(toDirectUrl('postgresql://user:pw@ep-abc-123-pooler.c-5.aws.neon.tech/neondb?sslmode=require&schema=x'))
    expect(out.host).toBe('ep-abc-123.c-5.aws.neon.tech')
    expect(out.username).toBe('user')
    expect(out.password).toBe('pw')
    expect(out.pathname).toBe('/neondb')
    expect(out.searchParams.get('sslmode')).toBe('require')
    expect(out.searchParams.get('schema')).toBe('x')
  })
  it('leaves an already direct host unchanged', () => {
    const u = 'postgresql://user:pw@ep-abc-123.c-5.aws.neon.tech/neondb?sslmode=require'
    expect(toDirectUrl(u)).toBe(u)
  })
})
