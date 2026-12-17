// Applies existing migrations to the `test` schema of the one database.
// DATABASE_URL is rewritten in the child process env only; nothing is written to disk.
import { spawnSync } from 'node:child_process'

try {
  process.loadEnvFile('.env.local')
} catch {
  // rely on real env vars
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}

const { withSchema } = await import('../lib/db-url.ts')
const env = { ...process.env, DATABASE_URL: withSchema(process.env.DATABASE_URL, 'test') }
const res = spawnSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'inherit', shell: true })
process.exit(res.status ?? 1)
