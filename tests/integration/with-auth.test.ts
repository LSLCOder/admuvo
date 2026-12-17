import { describe, expect, it, vi } from 'vitest'

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
vi.mock('next/server', () => ({ connection: async () => {} }))

import { auth } from '@clerk/nextjs/server'
import { withAuth } from '@/lib/http/with-auth'

const mockAuth = vi.mocked(auth) as unknown as ReturnType<typeof vi.fn>

describe('withAuth', () => {
  it('WS-2 withAuth returns 401 JSON when signed out', async () => {
    mockAuth.mockResolvedValue({ userId: null })
    const res = await withAuth(async () => new Response('ok'))(new Request('http://x'), {} as never)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized' })
  })

  it('WS-2 withAuth passes ctx and awaited params when signed in', async () => {
    mockAuth.mockResolvedValue({ userId: 'user_w', orgId: null })
    const res = await withAuth(async (_req, ctx, params) => Response.json({ ctx, params }))(
      new Request('http://x'),
      { params: Promise.resolve({ id: '7' }) },
    )
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.params).toEqual({ id: '7' })
    expect(body.ctx).toMatchObject({ userId: 'user_w', role: 'admin' })
  })

  it('withAuth rethrows non-Unauthorized errors', async () => {
    mockAuth.mockResolvedValue({ userId: 'user_w', orgId: null })
    const handler = withAuth(async () => {
      throw new Error('boom')
    })
    await expect(handler(new Request('http://x'), {} as never)).rejects.toThrow('boom')
  })
})
