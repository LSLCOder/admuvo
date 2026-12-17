import { db } from '@/lib/db'

/** Truncates every table in schema `test`. Refuses to run against any other schema. */
export async function resetDb(): Promise<void> {
  // Prisma qualifies model queries with DB_SCHEMA, but raw `current_schema()` stays `public` on the
  // pooled Neon connection, so guard on the configured schema; the TRUNCATE below is fully qualified.
  if (process.env.DB_SCHEMA !== 'test') {
    throw new Error(`resetDb refused: DB_SCHEMA is "${process.env.DB_SCHEMA ?? ''}", expected "test"`)
  }
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    select tablename::text as tablename from pg_tables
    where schemaname = 'test' and tablename <> '_prisma_migrations'`
  if (tables.length === 0) return
  const list = tables.map((t) => `"test"."${t.tablename.replace(/"/g, '""')}"`).join(', ')
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`)
}
