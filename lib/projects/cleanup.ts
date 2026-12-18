import 'server-only'
import { db } from '@/lib/db'
import { getCloudinary } from '@/lib/cloudinary'
import { describeError } from '@/lib/cloudinary/describe-error'
import { now } from '@/lib/credits/clock'

export { describeError }

export const MAX_CLEANUP_ATTEMPTS = 5
/** Upload signatures live 1 h; a pending upload's row is only processed once it is older than this. */
export const CLEANUP_MIN_AGE_MS = 2 * 60 * 60 * 1000
/** Stop starting new deletions after this long, well inside the cron route's maxDuration. */
export const CLEANUP_BUDGET_MS = 60_000

/** Writes (or refreshes) a cleanup row; logs and swallows a database failure. */
export async function recordCleanup(prefix: string, error: unknown): Promise<void> {
  const lastError = describeError(error)
  try {
    await db.assetCleanup.upsert({
      where: { prefix },
      create: { prefix, lastError, createdAt: now() },
      update: { lastError },
    })
  } catch (dbError) {
    console.error('[projects] cleanup row write failed', describeError(dbError))
  }
}

/**
 * Retries pending Cloudinary folder deletions, oldest first. Only rows older than 2 h are processed, so
 * an upload that is still in progress is never deleted under the user. Never throws on a Cloudinary failure.
 */
export async function cleanupAssets(opts: { batch?: number } = {}): Promise<{ cleaned: number; failed: number }> {
  const start = now().getTime()
  const rows = await db.assetCleanup.findMany({
    where: { attempts: { lt: MAX_CLEANUP_ATTEMPTS }, createdAt: { lt: new Date(start - CLEANUP_MIN_AGE_MS) } },
    orderBy: { createdAt: 'asc' },
    take: opts.batch ?? 20,
  })
  let cleaned = 0
  let failed = 0
  for (const row of rows) {
    if (now().getTime() - start >= CLEANUP_BUDGET_MS) break // the rest wait for tomorrow
    try {
      await getCloudinary().deletePrefix(row.prefix)
      await db.assetCleanup.delete({ where: { id: row.id } })
      cleaned++
    } catch (e) {
      failed++
      await db.assetCleanup.update({
        where: { id: row.id },
        data: { attempts: { increment: 1 }, lastError: describeError(e) },
      })
    }
  }
  return { cleaned, failed }
}
