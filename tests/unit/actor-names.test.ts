import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const getUserList = vi.fn()
vi.mock('@clerk/nextjs/server', () => ({ clerkClient: async () => ({ users: { getUserList } }) }))

import { resolveActorNames } from '@/lib/auth/actor-names'

beforeEach(() => getUserList.mockReset())

describe('resolveActorNames', () => {
  it('CR-14 full name, else primary email, else Unknown; one Clerk call with unique ids', async () => {
    getUserList.mockResolvedValueOnce({
      data: [
        { id: 'u1', firstName: 'Ada', lastName: 'Lovelace', emailAddresses: [], primaryEmailAddressId: null },
        { id: 'u2', firstName: null, lastName: null, primaryEmailAddressId: 'e2', emailAddresses: [{ id: 'e2', emailAddress: 'b@x.io' }] },
        { id: 'u3', firstName: null, lastName: null, primaryEmailAddressId: null, emailAddresses: [] },
      ],
    })
    const m = await resolveActorNames(['u1', 'u2', 'u1', null, 'u3', 'u4'])
    expect(getUserList).toHaveBeenCalledTimes(1)
    expect(getUserList).toHaveBeenCalledWith({ userId: ['u1', 'u2', 'u3', 'u4'], limit: 4 })
    expect([...m]).toEqual([['u1', 'Ada Lovelace'], ['u2', 'b@x.io'], ['u3', 'Unknown'], ['u4', 'Unknown']])
  })
  it('CR-14 a Clerk failure shows Unknown and does not throw', async () => {
    getUserList.mockImplementationOnce(async () => {
      throw new Error('down')
    })
    expect((await resolveActorNames(['u1'])).get('u1')).toBe('Unknown')
  })
  it('CR-14 no actors -> no Clerk call', async () => {
    expect((await resolveActorNames([null])).size).toBe(0)
    expect(getUserList).not.toHaveBeenCalled()
  })
})
