import { beforeAll, vi } from 'vitest'

process.loadEnvFile('.env.local')
// Must be set before @/lib/db is imported: all integration tests run in schema `test`.
process.env.DB_SCHEMA = 'test'

// `server-only` throws outside a React Server environment; neutralise it for tests.
vi.mock('server-only', () => ({}))

beforeAll(async () => {
  const { resetDb } = await import('./db')
  await resetDb()
})
