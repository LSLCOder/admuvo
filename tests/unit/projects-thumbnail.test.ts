import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/db', () => ({ db: {} }))
vi.mock('@/lib/cloudinary', () => ({ getCloudinary: vi.fn() }))
vi.mock('@/lib/auth/actor-names', () => ({ resolveActorNames: vi.fn() }))

import { thumbnailPublicId } from '@/lib/projects/read'

describe('thumbnailPublicId', () => {
  it('PR-7 thumbnail uses the approved version when set, else the original', () => {
    const p = { originalPublicId: 'admuvo/w/p/original', approvedVersionId: 'v1' }
    expect(thumbnailPublicId(p, 'admuvo/w/p/v1')).toBe('admuvo/w/p/v1')
    expect(thumbnailPublicId({ ...p, approvedVersionId: null }, 'admuvo/w/p/v1')).toBe('admuvo/w/p/original')
    expect(thumbnailPublicId(p, null)).toBe('admuvo/w/p/original')
  })
})
