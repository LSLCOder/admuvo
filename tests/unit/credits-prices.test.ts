import { describe, it, expect } from 'vitest'
import { PRICES, priceOf, toPaidActionEnum } from '@/lib/credits/prices'

describe('credit prices', () => {
  it('CR-10 prices: concept 2, background 2, remove_object 1, recolor 1', () => {
    expect(PRICES).toEqual({ concept: 2, background: 2, remove_object: 1, recolor: 1 })
    expect(priceOf('concept')).toBe(2)
    expect(priceOf('background')).toBe(2)
    expect(priceOf('remove_object')).toBe(1)
    expect(priceOf('recolor')).toBe(1)
  })
  it('CR-10 priceOf rejects actions not in the table', () => {
    for (const a of ['headline', 'resize', 'download', '', 'CONCEPT', 'toString', '__proto__', 'constructor']) {
      expect(priceOf(a)).toBeNull()
    }
  })
  it('CR-10 toPaidActionEnum maps keys to enum names', () => {
    expect(toPaidActionEnum('concept')).toBe('CONCEPT')
    expect(toPaidActionEnum('remove_object')).toBe('REMOVE_OBJECT')
    expect(toPaidActionEnum('background')).toBe('BACKGROUND')
    expect(toPaidActionEnum('recolor')).toBe('RECOLOR')
  })
})
