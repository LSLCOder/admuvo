import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/context', () => ({ getAuthContext: vi.fn().mockResolvedValue({ workspaceId: 'w' }) }))
vi.mock('@/lib/credits/read', () => ({ getBalanceOnce: vi.fn() }))

import { getBalanceOnce } from '@/lib/credits/read'
import { redirect } from 'next/navigation'
import { Unauthorized } from '@/lib/auth/errors'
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
    expect(err).toHaveBeenCalledWith('credits: balance unavailable', 'Error', 'P2028')
  })

  it('CR-13 a failure without a code logs "unknown"; a null rejection too', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getBalanceOnce).mockRejectedValueOnce(new Error('x'))
    await CreditPill()
    expect(err).toHaveBeenLastCalledWith('credits: balance unavailable', 'Error', 'unknown')
    vi.mocked(getBalanceOnce).mockRejectedValueOnce(null)
    await CreditPill()
    expect(err).toHaveBeenLastCalledWith('credits: balance unavailable', 'unknown', 'unknown')
  })

  it('CR-13 a healthy balance renders the total', async () => {
    vi.mocked(getBalanceOnce).mockResolvedValueOnce({ paused: false, total: 5, resetsAt: new Date('2027-01-01T00:00:00Z') } as never)
    expect(renderToStaticMarkup(await CreditPill())).toContain('5')
  })

  it('CR-13 the total and the word sit in one flex item, so the space between them is kept', async () => {
    vi.mocked(getBalanceOnce).mockResolvedValueOnce({ paused: false, total: 30, resetsAt: new Date('2027-01-01T00:00:00Z') } as never)
    const html = renderToStaticMarkup(await CreditPill())
    // A leading space in its own flex item collapses ("30credits"); inside one span it is kept.
    expect(html).toMatch(/<span>(<!-- -->)?<span[^>]*>30<\/span>(<!-- -->)? credits · resets Jan 1(<!-- -->)?<\/span>/)
  })

  it('CR-13 a Next interrupt (redirect) is rethrown, not swallowed', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getBalanceOnce).mockImplementationOnce(async () => redirect('/sign-in'))
    await expect(CreditPill()).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') })
    expect(err).not.toHaveBeenCalled()
  })

  it('CR-13 Unauthorized is rethrown (no fake pill when signed out)', async () => {
    vi.mocked(getBalanceOnce).mockRejectedValueOnce(new Unauthorized())
    await expect(CreditPill()).rejects.toBeInstanceOf(Unauthorized)
  })
})
