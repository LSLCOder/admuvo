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
