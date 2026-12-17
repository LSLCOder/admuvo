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

export function toPaidActionEnum(
  key: PaidActionKey,
): 'CONCEPT' | 'BACKGROUND' | 'REMOVE_OBJECT' | 'RECOLOR' {
  return key.toUpperCase() as 'CONCEPT' | 'BACKGROUND' | 'REMOVE_OBJECT' | 'RECOLOR'
}
