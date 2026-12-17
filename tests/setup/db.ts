import { db } from '@/lib/db'

/** Truncates every table in schema `test`. Refuses to run against any other schema. */
export async function resetDb(): Promise<void> {
  const [{ schema }] = await db.$queryRaw<{ schema: string }[]>`select current_schema()::text as schema`
  if (schema !== 'test') {
    throw new Error(`resetDb refused: connected schema is "${schema}", expected "test"`)
  }
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    select tablename::text as tablename from pg_tables
    where schemaname = 'test' and tablename <> '_prisma_migrations'`
  if (tables.length === 0) return
  const list = tables.map((t) => `"test"."${t.tablename.replace(/"/g, '""')}"`).join(', ')
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`)
}
