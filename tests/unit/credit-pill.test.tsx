import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/context', () => ({ getAuthContext: vi.fn().mockResolvedValue({ workspaceId: 'w' }) }))
vi.mock('@/lib/credits/read', () => ({ getBalanceOnce: vi.fn() }))

import { getBalanceOnce } from '@/lib/credits/read'
import { CreditPill } from '@/components/credit-pill'

describe('credit pill', () => {
  afterEach(() => vi.restoreAllMocks())

  it('CR-13 a failing balance read renders a neutral pill linking to activity and logs only the code', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getBalanceOnce).mockRejectedValueOnce(Object.assign(new Error('secret detail'), { code: 'P2028' }))
    const html = renderToStaticMarkup(await CreditPill())
    expect(html).toContain('Credits')
    expect(html).toContain('href="/app/activity"')
    expect(html).toContain('data-testid="credit-pill"')
    expect(err).toHaveBeenCalledWith('credits: balance unavailable', 'P2028')
  })

  it('CR-13 a failure without a code logs "unknown"; a null rejection too', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getBalanceOnce).mockRejectedValueOnce(new Error('x'))
    await CreditPill()
    expect(err).toHaveBeenLastCalledWith('credits: balance unavailable', 'unknown')
    vi.mocked(getBalanceOnce).mockRejectedValueOnce(null)
    await CreditPill()
    expect(err).toHaveBeenLastCalledWith('credits: balance unavailable', 'unknown')
  })

  it('CR-13 a healthy balance renders the total', async () => {
    vi.mocked(getBalanceOnce).mockResolvedValueOnce({ paused: false, total: 5, resetsAt: new Date('2027-01-01T00:00:00Z') } as never)
    expect(renderToStaticMarkup(await CreditPill())).toContain('5')
  })
})
