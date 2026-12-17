import 'server-only'
import { PrismaNeon } from '@prisma/adapter-neon'
import { PrismaClient } from '@/lib/generated/prisma/client'
import { env } from '@/lib/env'

function createClient() {
  const connectionString = env.DATABASE_URL
  // DB_SCHEMA selects a non-default schema: `test` (integration setup) or `e2e` (Playwright server). Unset -> `public`.
  const schema = process.env.DB_SCHEMA || undefined
  const adapter = new PrismaNeon({ connectionString }, schema ? { schema } : undefined)
  return new PrismaClient({ adapter })
}

const globalForDb = globalThis as unknown as { __db?: PrismaClient }

export const db = globalForDb.__db ?? createClient()
if (process.env.NODE_ENV !== 'production') globalForDb.__db = db
