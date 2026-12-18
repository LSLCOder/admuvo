import 'server-only'
import { cache } from 'react'
import { db } from '@/lib/db'
import { can } from '@/lib/auth/policy'
import { Forbidden } from '@/lib/auth/errors'
import type { AuthContext } from '@/lib/auth/types'
import type { CreditBucket, CreditKind, PaidAction, ReceiptStatus } from '@/lib/generated/prisma/enums'
import { getBudgetStatus } from '@/lib/credits/budget'
import { now } from '@/lib/credits/clock'
import { bucketBalances, ensureMonthRolled, lockWorkspace } from '@/lib/credits/ledger'
import { resetsAt } from '@/lib/credits/math'
import { sweepStuck } from '@/lib/credits/sweep'
import { TX_OPTIONS } from '@/lib/credits/types'

export type Balance = { total: number; monthly: number; bonus: number; resetsAt: Date; paused: boolean }

export type ActivityRow = {
  id: string
  createdAt: Date
  actorUserId: string | null
  kind: CreditKind
  bucket: CreditBucket
  amount: number
  action: PaidAction | null
  projectId: string | null
  receiptStatus: ReceiptStatus | null
}

const PAGE_SIZE = 50

/** The workspace's balance. Fails stuck receipts first, rolls the month if due, never shows a negative part. */
export async function getBalance(ctx: AuthContext): Promise<Balance> {
  await sweepStuck({ workspaceId: ctx.workspaceId })
  const b = await db.$transaction(async (tx) => {
    await lockWorkspace(tx, ctx.workspaceId)
    await ensureMonthRolled(tx, ctx)
    return bucketBalances(tx, ctx.workspaceId)
  }, TX_OPTIONS)
  const { paused } = await getBudgetStatus()
  const monthly = Math.max(0, b.monthly)
  const bonus = Math.max(0, b.bonus)
  return { total: monthly + bonus, monthly, bonus, resetsAt: resetsAt(now()), paused }
}

/** One getBalance per request (the header pill and the page share it). Keyed by the cached AuthContext. */
export const getBalanceOnce = cache(getBalance)

function encodeCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ t: row.createdAt.toISOString(), i: row.id })).toString('base64url')
}

/** A malformed cursor is not an error: the caller gets the first page. */
function decodeCursor(cursor: string | undefined): { at: Date; id: string } | null {
  if (!cursor) return null
  try {
    const v = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    const at = new Date(v.t)
    if (typeof v.i !== 'string' || Number.isNaN(at.getTime())) return null
    return { at, id: v.i }
  } catch {
    return null
  }
}

/** Ledger history of the workspace, newest first, 50 per page. Receipt details come from the entry's receipt. */
export async function getActivity(
  ctx: AuthContext,
  opts: { cursor?: string } = {},
): Promise<{ rows: ActivityRow[]; nextCursor: string | null }> {
  if (!can(ctx, 'credits.viewLog')) throw new Forbidden()
  await sweepStuck({ workspaceId: ctx.workspaceId })

  const after = decodeCursor(opts.cursor)
  const entries = await db.creditEntry.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      ...(after ? { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: PAGE_SIZE + 1,
  })
  const page = entries.slice(0, PAGE_SIZE)

  const receiptIds = [...new Set(page.flatMap((e) => (e.receiptId ? [e.receiptId] : [])))]
  const receipts = receiptIds.length
    ? await db.receipt.findMany({
        where: { workspaceId: ctx.workspaceId, id: { in: receiptIds } },
        select: { id: true, action: true, projectId: true, status: true },
      })
    : []
  const byId = new Map(receipts.map((r) => [r.id, r]))

  const rows = page.map((e): ActivityRow => {
    const r = e.receiptId ? byId.get(e.receiptId) : undefined
    return {
      id: e.id,
      createdAt: e.createdAt,
      actorUserId: e.actorUserId,
      kind: e.kind,
      bucket: e.bucket,
      amount: e.amount,
      action: r ? r.action : null,
      projectId: r ? r.projectId : null,
      receiptStatus: r ? r.status : null,
    }
  })
  return { rows, nextCursor: entries.length > PAGE_SIZE ? encodeCursor(page[PAGE_SIZE - 1]) : null }
}
