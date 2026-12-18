import type { PaidAction } from '@/lib/generated/prisma/enums'

// The only price table. Free actions never call reserve(); anything not here is rejected.
export type PaidActionKey = 'concept' | 'background' | 'remove_object' | 'recolor'

export const PRICES: Readonly<Record<PaidActionKey, number>> = Object.freeze({
  concept: 2,
  background: 2,
  remove_object: 1,
  recolor: 1,
})

export function priceOf(action: string): number | null {
  return Object.hasOwn(PRICES, action) ? PRICES[action as PaidActionKey] : null
}

const ENUM_OF: Readonly<Record<PaidActionKey, PaidAction>> = {
  concept: 'CONCEPT',
  background: 'BACKGROUND',
  remove_object: 'REMOVE_OBJECT',
  recolor: 'RECOLOR',
}

export function toPaidActionEnum(key: PaidActionKey): PaidAction {
  return ENUM_OF[key]
}
