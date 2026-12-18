import type { Prisma } from '@/lib/generated/prisma/client'

export type Tx = Prisma.TransactionClient

export type ReceiptState = 'WAITING' | 'DONE' | 'FAILED'

export type ReserveResult =
  | { ok: true; receiptId: string; cost: number; replayed: boolean; status: ReceiptState }
  | { ok: false; error: 'insufficient_credits'; resetsAt: Date }
  | { ok: false; error: 'budget_paused' }
  | { ok: false; error: 'key_conflict' }
  | { ok: false; error: 'unknown_action' }
  | { ok: false; error: 'invalid_key' }

export type ReserveInput = { action: string; idempotencyKey: string; projectId?: string }

// Every credits transaction: wait at most 15 s for a connection, run at most 20 s (lock waits included).
export const TX_OPTIONS = { timeout: 20000, maxWait: 15000 } as const
