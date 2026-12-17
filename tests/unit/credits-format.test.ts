import { describe, expect, it } from 'vitest'
import { creditsWord, formatResetDate, formatSigned, formatStamp, KIND_LABEL } from '@/lib/credits/format'

describe('credit formatting', () => {
  it('CR-14 reset date is "Jan 1" in UTC', () => {
    expect(formatResetDate(new Date('2027-01-01T00:00:00Z'))).toBe('Jan 1')
  })
  it('CR-14 amounts are signed', () => {
    expect(formatSigned(20)).toBe('+20')
    expect(formatSigned(-2)).toBe('-2')
    expect(formatSigned(0)).toBe('0')
  })
  it('CR-14 stamp is UTC', () => {
    expect(formatStamp(new Date('2026-12-17T09:05:00Z'))).toBe('Dec 17, 09:05 UTC')
  })
  it('CR-14 midnight renders 00:05, not 24:05', () => {
    expect(formatStamp(new Date('2026-12-17T00:05:00Z'))).toBe('Dec 17, 00:05 UTC')
  })
  it('CR-14 singular for 1 credit, plural for 0 and 2', () => {
    expect([0, 1, 2].map(creditsWord)).toEqual(['credits', 'credit', 'credits'])
  })
  it('CR-14 kinds have human labels', () => {
    expect(Object.values(KIND_LABEL)).toEqual(['Monthly grant', 'Welcome bonus', 'Expired', 'Charge', 'Refund'])
  })
})
