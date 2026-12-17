import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/credits/config-server', () => ({ creditsConfig: { pausePercent: 90 } }))
vi.mock('@/lib/credits/cloudinary-usage', () => ({ fetchCloudinaryUsage: vi.fn() }))

import { fetchCloudinaryUsage } from '@/lib/credits/cloudinary-usage'
import { getBudgetStatus, resetBudgetCacheForTests } from '@/lib/credits/budget'

const fetchMock = vi.mocked(fetchCloudinaryUsage)
const MIN = 60_000

describe('budget guard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T10:00:00Z'))
    fetchMock.mockReset()
    resetBudgetCacheForTests()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('CR-12 usage at 90% pauses; 89.9% allows', async () => {
    fetchMock.mockResolvedValueOnce({ usedPercent: 90 })
    expect(await getBudgetStatus()).toEqual({ paused: true, usedPercent: 90 })
    resetBudgetCacheForTests()
    fetchMock.mockResolvedValueOnce({ usedPercent: 89.9 })
    expect(await getBudgetStatus()).toEqual({ paused: false, usedPercent: 89.9 })
  })

  it('CR-12 cached for 5 minutes (one fetch for two calls 4 min apart; a second fetch after 5 min)', async () => {
    fetchMock.mockResolvedValue({ usedPercent: 10 })
    await getBudgetStatus()
    vi.setSystemTime(Date.now() + 4 * MIN)
    await getBudgetStatus()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + 1 * MIN)
    await getBudgetStatus()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('CR-12 fetch fails -> last value up to 1 h old is used', async () => {
    fetchMock.mockResolvedValueOnce({ usedPercent: 95 })
    await getBudgetStatus()
    vi.setSystemTime(Date.now() + 60 * MIN)
    fetchMock.mockRejectedValueOnce(new Error('down'))
    expect(await getBudgetStatus()).toEqual({ paused: true, usedPercent: 95 })
  })

  it('CR-12 fetch fails and last value older than 1 h -> allowed with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    fetchMock.mockResolvedValueOnce({ usedPercent: 95 })
    await getBudgetStatus()
    vi.setSystemTime(Date.now() + 60 * MIN + 1)
    fetchMock.mockRejectedValueOnce(new Error('down'))
    expect(await getBudgetStatus()).toEqual({ paused: false, usedPercent: null })
    expect(warn).toHaveBeenCalledWith('credits: budget unknown, allowing')
  })

  it('CR-12 first call fails -> allowed with a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    fetchMock.mockRejectedValueOnce(new Error('CLOUDINARY_URL is not set'))
    expect(await getBudgetStatus()).toEqual({ paused: false, usedPercent: null })
    expect(warn).toHaveBeenCalledWith('credits: budget unknown, allowing')
  })
})
