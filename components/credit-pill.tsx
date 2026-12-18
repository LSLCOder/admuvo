import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { Unauthorized } from '@/lib/auth/errors'
import { getAuthContext } from '@/lib/auth/context'
import { getBalanceOnce } from '@/lib/credits/read'
import { creditsWord, formatResetDate } from '@/lib/credits/format'

const PILL = 'inline-flex h-9 items-center rounded-full border border-border bg-surface px-3 text-[14px] whitespace-nowrap'

/** Same size as the pill, shown while the balance loads (no layout shift). */
export function CreditPillFallback() {
  return <span className={`${PILL} min-w-[176px] bg-stage`} aria-hidden="true" />
}

export async function CreditPill() {
  let balance
  try {
    balance = await getBalanceOnce(await getAuthContext())
  } catch (e) {
    // Next's internal interrupts (postpone, redirect, notFound...) and a signed-out render must propagate.
    unstable_rethrow(e)
    if (e instanceof Unauthorized) throw e
    // Never let a credits hiccup break every /app page: log the code only, show a neutral pill.
    console.error(
      'credits: balance unavailable',
      (e as Error | null)?.name ?? 'unknown',
      (e as { code?: unknown } | null)?.code ?? 'unknown',
    )
    return (
      <Link
        href="/app/activity"
        className={`${PILL} min-w-[176px] justify-center text-muted hover:bg-stage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`}
        data-testid="credit-pill"
      >
        <span className="font-medium text-ink">Credits</span>
      </Link>
    )
  }
  return (
    <Link
      href="/app/activity"
      className={`${PILL} min-w-[176px] justify-center text-muted hover:bg-stage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`}
      data-testid="credit-pill"
    >
      {balance.paused ? (
        <span className="font-medium text-ink">Paused - AI busy</span>
      ) : (
        // One flex item: a leading space in a separate flex item collapses ("30credits").
        <span>
          <span className="font-medium tabular-nums text-credit">{balance.total}</span>
          {` ${creditsWord(balance.total)} · resets ${formatResetDate(balance.resetsAt)}`}
        </span>
      )}
    </Link>
  )
}
