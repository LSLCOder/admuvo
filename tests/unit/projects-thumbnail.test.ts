import { describe, expect, it } from 'vitest'
import { thumbnailPublicId } from '@/lib/projects/thumbnail'

describe('thumbnailPublicId', () => {
  it('PR-7 thumbnail uses the approved version when set, else the original', () => {
    const p = { originalPublicId: 'admuvo/w/p/original', approvedVersionId: 'v1' }
    expect(thumbnailPublicId(p, 'admuvo/w/p/v1')).toBe('admuvo/w/p/v1')
    expect(thumbnailPublicId({ ...p, approvedVersionId: null }, 'admuvo/w/p/v1')).toBe('admuvo/w/p/original')
    expect(thumbnailPublicId(p, null)).toBe('admuvo/w/p/original')
  })
})
