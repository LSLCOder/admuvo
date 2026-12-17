import { Prisma } from '@/lib/generated/prisma/client'

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/

/**
 * Schema-qualified, quoted table reference for raw SQL. Pooled Neon connections report
 * `current_schema()` as `public` even in tests, so raw SQL must never use unqualified names.
 */
export function qualifiedTable(name: string, schema: string = process.env.DB_SCHEMA || 'public'): Prisma.Sql {
  if (!IDENT.test(name)) throw new Error(`invalid table name: ${JSON.stringify(name)}`)
  if (!IDENT.test(schema)) throw new Error(`invalid schema name: ${JSON.stringify(schema)}`)
  return Prisma.raw(`"${schema}"."${name}"`)
}
