import type { CreditKind, PaidAction, ReceiptStatus } from '@/lib/generated/prisma/enums'

const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const STAMP = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
})

/** "Jan 1" (UTC). */
export const formatResetDate = (d: Date): string => DAY.format(d)

/** "Dec 17, 12:00 UTC". */
export const formatStamp = (d: Date): string => `${STAMP.format(d)} UTC`

/** "credit" for exactly 1, else "credits". */
export const creditsWord = (n: number): string => (n === 1 ? 'credit' : 'credits')

/** "+20" / "-2" / "0". */
export function formatSigned(n: number): string {
  if (n > 0) return `+${n}`
  return String(n)
}

export const KIND_LABEL: Record<CreditKind, string> = {
  GRANT_MONTHLY: 'Monthly grant',
  GRANT_WELCOME: 'Welcome bonus',
  EXPIRE: 'Expired',
  RESERVE: 'Charge',
  REFUND: 'Refund',
}

export const ACTION_LABEL: Record<PaidAction, string> = {
  CONCEPT: 'Concept',
  BACKGROUND: 'Background',
  REMOVE_OBJECT: 'Remove object',
  RECOLOR: 'Recolor',
}

export const STATUS_LABEL: Record<ReceiptStatus, string> = {
  WAITING: 'Pending',
  DONE: 'Done',
  FAILED: 'Failed',
}
