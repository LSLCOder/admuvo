import type { Env } from '@/lib/env-schema'

export type CreditsConfig = {
  personalMonthly: number
  orgMonthly: number
  welcomeBonus: number
  pausePercent: number
  stuckMinutes: number
}

// Pure and import-safe for unit tests. The server constant lives in config-server.ts.
export function creditsConfigFrom(env: Partial<Env>): CreditsConfig {
  return {
    personalMonthly: Number(env.CREDITS_PERSONAL_MONTHLY ?? 20),
    orgMonthly: Number(env.CREDITS_ORG_MONTHLY ?? 30),
    welcomeBonus: Number(env.CREDITS_WELCOME_BONUS ?? 10),
    pausePercent: Number(env.CLOUDINARY_BUDGET_PAUSE_PERCENT ?? 90),
    stuckMinutes: Number(env.RECEIPT_STUCK_MINUTES ?? 5),
  }
}
