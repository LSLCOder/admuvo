import 'server-only'
import type { AuthContext } from '@/lib/auth/types'
import { qualifiedTable } from '@/lib/db-tables'
import { now } from '@/lib/credits/clock'
import { creditsConfig } from '@/lib/credits/config-server'
import { monthKey, rolloverPlan, type Balances } from '@/lib/credits/math'
import type { Tx } from '@/lib/credits/types'

// Shared transaction helpers for reserve / settle / getBalance. Every caller runs inside one
// interactive transaction that has called lockWorkspace() first, so all ledger writes for a
// workspace are serialized by its row lock.

/** Row-locks the workspace until the transaction ends. Throws if it does not exist. */
export async function lockWorkspace(tx: Tx, workspaceId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM ${qualifiedTable('Workspace')} WHERE id = ${workspaceId} FOR UPDATE`
  if (rows.length === 0) throw new Error('workspace not found')
}

/** Current monthly and bonus balances (sum of the ledger per bucket). */
export async function bucketBalances(tx: Tx, workspaceId: string): Promise<Balances> {
  const [row] = await tx.$queryRaw<Balances[]>`
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE bucket = 'MONTHLY'), 0)::int AS monthly,
      COALESCE(SUM(amount) FILTER (WHERE bucket = 'BONUS'), 0)::int AS bonus
    FROM ${qualifiedTable('CreditEntry')}
    WHERE "workspaceId" = ${workspaceId}`
  return { monthly: row.monthly, bonus: row.bonus }
}

/**
 * Writes this month's EXPIRE + GRANT_MONTHLY (and the per-user welcome bonus for a personal
 * workspace) if they are not written yet. Idempotent within a month. Caller must hold the lock.
 */
export async function ensureMonthRolled(tx: Tx, ctx: AuthContext): Promise<void> {
  const workspaceId = ctx.workspaceId
  const currentMonth = monthKey(now())

  const last = await tx.creditEntry.findFirst({
    where: { workspaceId, kind: 'GRANT_MONTHLY', grantKey: { startsWith: `monthly:${workspaceId}:` } },
    orderBy: { grantKey: 'desc' },
    select: { grantKey: true },
  })
  const lastGrantMonth = last ? last.grantKey!.slice(-7) : null
  // A later month already granted (another server's clock is ahead): never roll "back".
  const rolled = lastGrantMonth !== null && lastGrantMonth >= currentMonth

  const welcomeKey = `welcome:${ctx.userId}`
  const welcomeDue =
    ctx.workspaceKind === 'PERSONAL' &&
    (await tx.creditEntry.findUnique({ where: { grantKey: welcomeKey }, select: { id: true } })) === null

  if (rolled && !welcomeDue) return

  const plan = rolloverPlan({
    b: await bucketBalances(tx, workspaceId),
    lastGrantMonth: rolled ? currentMonth : lastGrantMonth,
    currentMonth,
    allowance: ctx.workspaceKind === 'PERSONAL' ? creditsConfig.personalMonthly : creditsConfig.orgMonthly,
    welcome: { due: welcomeDue, amount: creditsConfig.welcomeBonus },
    workspaceId,
    clerkUserId: ctx.userId,
  })
  // A grantKey unique violation here would be a bug (the lock serializes callers): let it throw.
  await tx.creditEntry.createMany({
    data: plan.map((p) => ({ workspaceId, kind: p.kind, bucket: p.bucket, amount: p.amount, grantKey: p.grantKey })),
  })
}

/**
 * ensureMonthRolled() for callers without an AuthContext (settle, sweeper): builds the context from
 * the Workspace row. A personal workspace keeps its owner as userId, so the welcome check stays
 * correct; an org workspace never gets a welcome grant, so its userId is unused. Caller holds the lock.
 */
export async function ensureMonthRolledFor(tx: Tx, workspaceId: string): Promise<void> {
  const ws = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { kind: true, clerkUserId: true } })
  if (ws.kind === 'PERSONAL' && !ws.clerkUserId) throw new Error('personal workspace without clerkUserId')
  await ensureMonthRolled(tx, {
    workspaceId,
    workspaceKind: ws.kind,
    userId: ws.clerkUserId ?? '',
    role: 'admin',
  })
}
