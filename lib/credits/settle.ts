import 'server-only'
import { db } from '@/lib/db'
import { now } from '@/lib/credits/clock'
import { ensureMonthRolledFor, lockWorkspace } from '@/lib/credits/ledger'
import { TX_OPTIONS, type ReceiptState } from '@/lib/credits/types'

export type SettleResult = { changed: boolean; status: ReceiptState }

/**
 * Finishes a WAITING receipt exactly once. The conditional update (`status = WAITING`) is the
 * single-winner gate: of any number of concurrent settles (and the sweeper), only one changes the
 * row, and only that one may write refunds, in the same transaction. Later calls change nothing and
 * report the receipt's current status.
 */
export async function settle(
  receiptId: string,
  outcome: 'done' | 'failed',
  reason?: string,
  opts?: { expectedWorkspaceId?: string },
): Promise<SettleResult> {
  const status = outcome === 'done' ? 'DONE' : 'FAILED'
  return db.$transaction(async (tx): Promise<SettleResult> => {
    const receipt = await tx.receipt.findUnique({ where: { id: receiptId }, select: { workspaceId: true } })
    // A receipt of another workspace looks exactly like an unknown one (no information leak).
    if (!receipt || (opts?.expectedWorkspaceId !== undefined && receipt.workspaceId !== opts.expectedWorkspaceId)) {
      throw new Error('receipt not found')
    }
    // Same lock order as reserve(): workspace row first. Taken for both outcomes (cheap, and it keeps
    // settle, reserve and the month rollover for one workspace strictly serialized).
    await lockWorkspace(tx, receipt.workspaceId)

    const { count } = await tx.receipt.updateMany({
      where: { id: receiptId, status: 'WAITING' },
      data: { status, settledAt: now(), failureReason: outcome === 'failed' ? (reason ?? null) : null },
    })
    if (count === 0) {
      const current = await tx.receipt.findUniqueOrThrow({ where: { id: receiptId }, select: { status: true } })
      return { changed: false, status: current.status }
    }
    if (outcome === 'failed') {
      // Move the workspace into the current month first, so a refund of last month's charge lands in
      // this month's MONTHLY bucket and is never expired by a later rollover (spec: refunds count as
      // this month's monthly credits).
      await ensureMonthRolledFor(tx, receipt.workspaceId)
      const reserved = await tx.creditEntry.findMany({
        where: { receiptId, kind: 'RESERVE' },
        select: { workspaceId: true, bucket: true, amount: true },
      })
      // Mirrors each RESERVE (same bucket, positive amount). A unique (receiptId, kind, bucket)
      // violation here would be a bug: let it throw and roll the status change back.
      await tx.creditEntry.createMany({
        data: reserved.map((r) => ({
          workspaceId: r.workspaceId,
          kind: 'REFUND' as const,
          bucket: r.bucket,
          amount: -r.amount,
          receiptId,
          actorUserId: null,
        })),
      })
    }
    return { changed: true, status }
  }, TX_OPTIONS)
}
