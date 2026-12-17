import { defineConfig } from 'prisma/config'

// Prisma 7 does not load .env files itself. loadEnvFile never overrides variables
// that are already set, so scripts can still rewrite DATABASE_URL for a child process.
try {
  process.loadEnvFile('.env.local')
} catch {
  // no .env.local (CI/Vercel provide real env vars)
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
})
