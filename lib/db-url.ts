/**
 * Returns `url` with the Postgres schema selected via the `schema` query parameter
 * (understood by Prisma Migrate). Everything else in the URL is preserved.
 */
export function withSchema(url: string, schema: string): string {
  if (!schema || !schema.trim()) throw new Error('withSchema: schema must not be empty')
  const parsed = new URL(url)
  parsed.searchParams.set('schema', schema.trim())
  return parsed.toString()
}

/** Neon: switches a pooled host (`ep-xxx-pooler.…`) to the direct one. No-op when not pooled. */
export function toDirectUrl(url: string): string {
  const parsed = new URL(url)
  const [first, ...rest] = parsed.hostname.split('.')
  if (!first.endsWith('-pooler')) return url
  parsed.hostname = [first.slice(0, -'-pooler'.length), ...rest].join('.')
  return parsed.toString()
}
