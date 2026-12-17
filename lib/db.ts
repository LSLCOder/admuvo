import 'server-only'
import { PrismaNeon } from '@prisma/adapter-neon'
import { PrismaClient } from '@/lib/generated/prisma/client'

function createClient() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is not set')
  // DB_SCHEMA is set by the integration test setup only; the app uses the default schema.
  const schema = process.env.DB_SCHEMA || undefined
  const adapter = new PrismaNeon({ connectionString }, schema ? { schema } : undefined)
  return new PrismaClient({ adapter })
}

const globalForDb = globalThis as unknown as { __db?: PrismaClient }

export const db = globalForDb.__db ?? createClient()
if (process.env.NODE_ENV !== 'production') globalForDb.__db = db
