import 'server-only'
import { db } from '@/lib/db'
import { now } from '@/lib/credits/clock'
import { creditsConfig } from '@/lib/credits/config-server'
import { settle } from '@/lib/credits/settle'

/**
 * Fails (reason `timeout`) and refunds every WAITING receipt older than the stuck timeout, across
 * all workspaces or only `workspaceId`. Returns how many this call changed: a receipt that a
 * concurrent settle() finished first, or whose settle() threw (logged, then skipped), is not counted.
 */
export async function sweepStuck(opts: { workspaceId?: string } = {}): Promise<number> {
  const cutoff = new Date(now().getTime() - creditsConfig.stuckMinutes * 60_000)
  const stuck = await db.receipt.findMany({
    where: { status: 'WAITING', createdAt: { lt: cutoff }, ...(opts.workspaceId ? { workspaceId: opts.workspaceId } : {}) },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  let changed = 0
  for (const { id } of stuck) {
    try {
      if ((await settle(id, 'failed', 'timeout')).changed) changed++
    } catch (err) {
      // One bad receipt must not block every later one. Log only the id and the Prisma error code
      // (messages can carry connection details).
      const code = (err as { code?: unknown }).code
      console.error('credits: sweep failed for receipt', id, typeof code === 'string' ? code : 'unknown')
    }
  }
  return changed
}
