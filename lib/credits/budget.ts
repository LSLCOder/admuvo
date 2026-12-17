import 'server-only'
import { creditsConfig } from '@/lib/credits/config-server'
import { fetchCloudinaryUsage } from '@/lib/credits/cloudinary-usage'
import { now } from '@/lib/credits/clock'

const FRESH_MS = 5 * 60_000
const STALE_OK_MS = 60 * 60_000

export type BudgetStatus = { paused: boolean; usedPercent: number | null }

let last: { usedPercent: number; at: number } | null = null

function status(usedPercent: number): BudgetStatus {
  return { paused: usedPercent >= creditsConfig.pausePercent, usedPercent }
}

// Cached 5 min. If Cloudinary fails, reuse the last value for up to 1 h; with nothing
// known, fail open (allow) and warn, so a Cloudinary hiccup never blocks every user.
export async function getBudgetStatus(): Promise<BudgetStatus> {
  const t = now().getTime()
  if (last && t - last.at < FRESH_MS) return status(last.usedPercent)
  try {
    const { usedPercent } = await fetchCloudinaryUsage()
    last = { usedPercent, at: t }
    return status(usedPercent)
  } catch {
    if (last && t - last.at <= STALE_OK_MS) return status(last.usedPercent)
    console.warn('credits: budget unknown, allowing')
    return { paused: false, usedPercent: null }
  }
}

export function resetBudgetCacheForTests(): void {
  last = null
}
