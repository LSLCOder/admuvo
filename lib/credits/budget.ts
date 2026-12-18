import 'server-only'
import { creditsConfig } from '@/lib/credits/config-server'
import { fetchCloudinaryUsage } from '@/lib/credits/cloudinary-usage'
import { now } from '@/lib/credits/clock'

const FRESH_MS = 5 * 60_000
const STALE_OK_MS = 60 * 60_000
const RETRY_BACKOFF_MS = 60_000

export type BudgetStatus = { paused: boolean; usedPercent: number | null }

let last: { usedPercent: number; at: number } | null = null
let lastFailedAt: number | null = null

function status(usedPercent: number): BudgetStatus {
  return { paused: usedPercent >= creditsConfig.pausePercent, usedPercent }
}

// Value to use while Cloudinary is unavailable: the last known one (<= 1 h old), else allow.
function fallback(t: number, warn: boolean): BudgetStatus {
  if (last && t - last.at <= STALE_OK_MS) return status(last.usedPercent)
  if (warn) console.warn('credits: budget unknown, allowing')
  return { paused: false, usedPercent: null }
}

// Cached 5 min. If Cloudinary fails, reuse the last value for up to 1 h; with nothing
// known, fail open (allow) and warn, so a Cloudinary hiccup never blocks every user.
// After a failed attempt, do not call Cloudinary again for 60 s (and warn once per attempt).
export async function getBudgetStatus(): Promise<BudgetStatus> {
  const t = now().getTime()
  if (last && t - last.at < FRESH_MS) return status(last.usedPercent)
  if (lastFailedAt !== null && t - lastFailedAt < RETRY_BACKOFF_MS) return fallback(t, false)
  try {
    const { usedPercent } = await fetchCloudinaryUsage()
    last = { usedPercent, at: t }
    lastFailedAt = null
    return status(usedPercent)
  } catch {
    lastFailedAt = t
    return fallback(t, true)
  }
}

export function resetBudgetCacheForTests(): void {
  last = null
  lastFailedAt = null
}
