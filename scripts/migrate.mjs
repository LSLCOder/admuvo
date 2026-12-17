// Runs Prisma migrations against ONE schema at a time of the single shared database.
// DATABASE_URL is rewritten in the child process env only; nothing is written to disk.
//
//   node scripts/migrate.mjs deploy <schema> [<schema> ...]   prisma migrate deploy (never resets)
//   node scripts/migrate.mjs new <name>                       prisma migrate dev --name <name>, ONLY in scratch schema `migrations_dev`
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

const { withSchema, toDirectUrl } = await import('../lib/db-url.ts')
const [mode, ...rest] = process.argv.slice(2)

function prisma(schema, args) {
  const env = { ...process.env, DATABASE_URL: withSchema(toDirectUrl(process.env.DATABASE_URL), schema) }
  const res = spawnSync('npx', ['prisma', ...args], { env, stdio: 'inherit', shell: true })
  return res.status ?? 1
}

if (mode === 'deploy') {
  if (rest.length === 0) {
    console.error('usage: migrate.mjs deploy <schema> [<schema> ...]')
    process.exit(1)
  }
  for (const schema of rest) {
    console.log(`\n== prisma migrate deploy -> schema "${schema}" ==`)
    const code = prisma(schema, ['migrate', 'deploy'])
    if (code !== 0) process.exit(code)
  }
} else if (mode === 'new') {
  const name = rest[0]
  if (!name || !/^[a-z0-9_]+$/i.test(name)) {
    console.error('usage: migrate.mjs new <migration_name>  (letters, digits, underscore)')
    process.exit(1)
  }
  console.log('== prisma migrate dev in scratch schema "migrations_dev" (never public) ==')
  process.exit(prisma('migrations_dev', ['migrate', 'dev', '--name', name]))
} else {
  console.error('usage: migrate.mjs deploy <schema...> | new <name>')
  process.exit(1)
}
