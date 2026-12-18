import 'server-only'
import type { AuthContext } from '@/lib/auth/types'
import { db } from '@/lib/db'
import { getBudgetStatus } from '@/lib/credits/budget'
import { now } from '@/lib/credits/clock'
import { bucketBalances, ensureMonthRolled, lockWorkspace } from '@/lib/credits/ledger'
import { resetsAt, splitCharge } from '@/lib/credits/math'
import { priceOf, toPaidActionEnum, type PaidActionKey } from '@/lib/credits/prices'
import { TX_OPTIONS, type ReserveInput, type ReserveResult } from '@/lib/credits/types'

/**
 * Charges `ctx.workspaceId` for one paid action, exactly once per (workspace, idempotencyKey).
 * Runs in one transaction holding the workspace row lock, so concurrent calls for a workspace are
 * serialized: a duplicate key always sees the first receipt and replays it.
 */
export async function reserve(ctx: AuthContext, input: ReserveInput): Promise<ReserveResult> {
  const keyLength = input.idempotencyKey.length
  if (keyLength < 1 || keyLength > 200) return { ok: false, error: 'invalid_key' }
  const cost = priceOf(input.action)
  if (cost === null) return { ok: false, error: 'unknown_action' }
  const action = toPaidActionEnum(input.action as PaidActionKey)
  const workspaceId = ctx.workspaceId

  // May call Cloudinary: never while holding the row lock. Applied only after the replay lookup.
  const budget = await getBudgetStatus()

  return db.$transaction(async (tx): Promise<ReserveResult> => {
    await lockWorkspace(tx, workspaceId)

    const existing = await tx.receipt.findUnique({
      where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey: input.idempotencyKey } },
      select: { id: true, action: true, cost: true, status: true },
    })
    if (existing) {
      if (existing.action !== action) return { ok: false, error: 'key_conflict' }
      return { ok: true, receiptId: existing.id, cost: existing.cost, replayed: true, status: existing.status }
    }

    await ensureMonthRolled(tx, ctx)

    if (budget.paused) return { ok: false, error: 'budget_paused' }

    const split = splitCharge(await bucketBalances(tx, workspaceId), cost)
    if (!split) return { ok: false, error: 'insufficient_credits', resetsAt: resetsAt(now()) }

    const receipt = await tx.receipt.create({
      data: {
        workspaceId,
        actorUserId: ctx.userId,
        idempotencyKey: input.idempotencyKey,
        action,
        cost,
        projectId: input.projectId,
      },
      select: { id: true },
    })
    const parts = [
      { bucket: 'MONTHLY' as const, amount: split.monthly },
      { bucket: 'BONUS' as const, amount: split.bonus },
    ].filter((p) => p.amount > 0)
    await tx.creditEntry.createMany({
      data: parts.map((p) => ({
        workspaceId,
        kind: 'RESERVE' as const,
        bucket: p.bucket,
        amount: -p.amount,
        receiptId: receipt.id,
        actorUserId: ctx.userId,
      })),
    })
    return { ok: true, receiptId: receipt.id, cost, replayed: false, status: 'WAITING' }
  }, TX_OPTIONS)
}
