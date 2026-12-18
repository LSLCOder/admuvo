import 'server-only'
import { db } from '@/lib/db'
import { getCloudinary } from '@/lib/cloudinary'

export const MAX_CLEANUP_ATTEMPTS = 5

/** `Name: message`, never more than 500 chars. Cloudinary errors carry no secrets in name/message. */
export function describeError(e: unknown): string {
  const text = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
  return text.slice(0, 500)
}

/** Retries pending Cloudinary folder deletions, oldest first. Never throws on a Cloudinary failure. */
export async function cleanupAssets(opts: { batch?: number } = {}): Promise<{ cleaned: number; failed: number }> {
  const rows = await db.assetCleanup.findMany({
    where: { attempts: { lt: MAX_CLEANUP_ATTEMPTS } },
    orderBy: { createdAt: 'asc' },
    take: opts.batch ?? 20,
  })
  let cleaned = 0
  let failed = 0
  for (const row of rows) {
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
