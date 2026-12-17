import { describe, it, expect } from 'vitest'
import { qualifiedTable } from '@/lib/db-tables'

describe('qualifiedTable', () => {
  it('quotes schema and table', () => {
    expect(qualifiedTable('CreditEntry', 'test').sql).toBe('"test"."CreditEntry"')
  })
  it('defaults the schema to DB_SCHEMA or public', () => {
    const prev = process.env.DB_SCHEMA
    try {
      process.env.DB_SCHEMA = 'e2e'
      expect(qualifiedTable('Receipt').sql).toBe('"e2e"."Receipt"')
      delete process.env.DB_SCHEMA
      expect(qualifiedTable('Receipt').sql).toBe('"public"."Receipt"')
      process.env.DB_SCHEMA = ''
      expect(qualifiedTable('Receipt').sql).toBe('"public"."Receipt"')
    } finally {
      if (prev === undefined) delete process.env.DB_SCHEMA
      else process.env.DB_SCHEMA = prev
    }
  })
  it('rejects injection, empty and dotted names', () => {
    for (const bad of ['x"; drop', '', 'a.b', '1abc', 'a b']) {
      expect(() => qualifiedTable(bad, 'test')).toThrow()
      expect(() => qualifiedTable('CreditEntry', bad)).toThrow()
    }
  })
})
