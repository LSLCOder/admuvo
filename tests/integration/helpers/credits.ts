import { randomUUID } from 'node:crypto'
import { db } from '@/lib/db'
import { ensureWorkspace } from '@/lib/auth/context'
import type { AuthContext } from '@/lib/auth/types'
import { monthKey } from '@/lib/credits/math'
import { now } from '@/lib/credits/clock'

/** A real AuthContext backed by a real Workspace row (created via ensureWorkspace). */
export async function makeCtx(kind: 'PERSONAL' | 'ORG', userId: string, orgId?: string): Promise<AuthContext> {
  const ws =
    kind === 'PERSONAL'
      ? await ensureWorkspace({ kind: 'PERSONAL', clerkUserId: userId })
      : await ensureWorkspace({ kind: 'ORG', clerkOrgId: orgId ?? `org_${randomUUID()}` })
  return { userId, workspaceId: ws.id, workspaceKind: ws.kind, role: 'admin' }
}

/**
 * Test-only grant.
 * - MONTHLY: writes this month's GRANT_MONTHLY (real grantKey `monthly:<ws>:<YYYY-MM>` of `now()`), so the
 *   workspace counts as already rolled over this month with `amount` monthly credits. Once per ws and month.
 * - BONUS: writes a GRANT_WELCOME with a test-only grantKey (does not satisfy the per-user welcome check).
 */
export async function grant(wsId: string, bucket: 'MONTHLY' | 'BONUS', amount: number): Promise<void> {
  await db.creditEntry.create({
    data:
      bucket === 'MONTHLY'
        ? { workspaceId: wsId, kind: 'GRANT_MONTHLY', bucket, amount, grantKey: `monthly:${wsId}:${monthKey(now())}` }
        : { workspaceId: wsId, kind: 'GRANT_WELCOME', bucket, amount, grantKey: `test-bonus:${wsId}:${randomUUID()}` },
  })
}

/** Current bucket balances straight from the ledger. */
export async function balances(wsId: string): Promise<{ monthly: number; bonus: number }> {
  const rows = await db.creditEntry.groupBy({ by: ['bucket'], where: { workspaceId: wsId }, _sum: { amount: true } })
  const of = (b: string) => rows.find((r) => r.bucket === b)?._sum.amount ?? 0
  return { monthly: of('MONTHLY'), bonus: of('BONUS') }
}

export const uid = (p = 'user') => `${p}_${randomUUID()}`
