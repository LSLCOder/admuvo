// Pure ledger math: no I/O, no env.

export type Balances = { monthly: number; bonus: number }

export type PlannedEntry = {
  kind: 'EXPIRE' | 'GRANT_MONTHLY' | 'GRANT_WELCOME'
  bucket: 'MONTHLY' | 'BONUS'
  amount: number
  grantKey: string
}

export function monthKey(d: Date): string {
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  return `${d.getUTCFullYear()}-${m}`
}

export function resetsAt(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0, 0))
}

// Monthly is spent first, then bonus. A negative monthly bucket is not spendable.
export function splitCharge(b: Balances, cost: number): { monthly: number; bonus: number } | null {
  const availMonthly = Math.max(0, b.monthly)
  if (availMonthly + b.bonus < cost) return null
  const monthly = Math.min(availMonthly, cost)
  return { monthly, bonus: cost - monthly }
}

export function rolloverPlan(input: {
  b: Balances
  lastGrantMonth: string | null
  currentMonth: string
  allowance: number
  welcome: { due: boolean; amount: number }
  workspaceId: string
  clerkUserId: string
}): PlannedEntry[] {
  const { b, lastGrantMonth, currentMonth, allowance, welcome, workspaceId, clerkUserId } = input
  const plan: PlannedEntry[] = []
  if (lastGrantMonth !== currentMonth) {
    if (b.monthly > 0) {
      plan.push({ kind: 'EXPIRE', bucket: 'MONTHLY', amount: -b.monthly, grantKey: `expire:${workspaceId}:${currentMonth}` })
    }
    plan.push({ kind: 'GRANT_MONTHLY', bucket: 'MONTHLY', amount: allowance, grantKey: `monthly:${workspaceId}:${currentMonth}` })
  }
  if (welcome.due) {
    plan.push({ kind: 'GRANT_WELCOME', bucket: 'BONUS', amount: welcome.amount, grantKey: `welcome:${clerkUserId}` })
  }
  return plan
}
