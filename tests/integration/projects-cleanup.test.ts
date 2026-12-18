import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.ADMUVO_FAKE_PROVIDERS = '1'
})

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))

import { db } from '@/lib/db'
import { getCloudinary } from '@/lib/cloudinary'
import { fakeCloudinary } from '@/lib/cloudinary/fake'
import { cleanupAssets } from '@/lib/projects/cleanup'
import { createProjectFor } from '@/lib/projects/create'
import { createUploadSignatureFor } from '@/lib/projects/upload'
import { cleanupPrefix, originalPublicId } from '@/lib/projects/rules'
import { resetDb } from '../setup/db'
import { makeCtx, uid } from './helpers/projects'

const T0 = new Date('2031-05-01T10:00:00Z')
const at = (ms: number) => new Date(T0.getTime() + ms)
const MIN = 60_000
const HOUR = 60 * MIN

beforeEach(async () => {
  await resetDb()
  fakeCloudinary.reset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const prefixCalls = () => fakeCloudinary.calls.filter((c) => c.method === 'deletePrefix').map((c) => c.arg)

describe('PR-10 orphaned uploads', () => {
  it('uses the fake provider', () => {
    expect(getCloudinary()).toBe(fakeCloudinary)
  })

  it('PR-10 a signature writes a pending cleanup row; an unfinished upload is cleaned after 2 h, not before', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const sig = await createUploadSignatureFor(ctx)
    if (!sig.ok) throw new Error('expected a signature')
    const prefix = cleanupPrefix(ctx.workspaceId, sig.projectId)
    expect(await db.assetCleanup.findUnique({ where: { prefix } })).toMatchObject({ prefix, attempts: 0 })
    // The upload lands but createProject never runs (tab closed).
    fakeCloudinary.seed({ publicId: originalPublicId(ctx.workspaceId, sig.projectId), format: 'jpg', bytes: 1, width: 800, height: 800 })

    vi.setSystemTime(at(2 * HOUR - MIN))
    expect(await cleanupAssets()).toEqual({ cleaned: 0, failed: 0 })
    expect(prefixCalls()).toEqual([])
    expect(await db.assetCleanup.count()).toBe(1)

    vi.setSystemTime(at(2 * HOUR + MIN))
    expect(await cleanupAssets()).toEqual({ cleaned: 1, failed: 0 })
    expect(prefixCalls()).toEqual([prefix])
    expect(await db.assetCleanup.count()).toBe(0)
    await expect(fakeCloudinary.getAsset(originalPublicId(ctx.workspaceId, sig.projectId))).rejects.toThrow()
  })

  it('PR-10 a completed project has no cleanup row (also after a replay), and the cron leaves its asset alone', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const sig = await createUploadSignatureFor(ctx)
    if (!sig.ok) throw new Error('expected a signature')
    fakeCloudinary.seed({ publicId: originalPublicId(ctx.workspaceId, sig.projectId), format: 'jpg', bytes: 1, width: 800, height: 800 })
    expect(await createProjectFor(ctx, { projectId: sig.projectId, name: 'Mug' })).toEqual({ ok: true, projectId: sig.projectId })
    expect(await db.assetCleanup.count()).toBe(0)

    // A replay also removes a pending row (e.g. one re-created by a stale request).
    const prefix = cleanupPrefix(ctx.workspaceId, sig.projectId)
    await db.assetCleanup.create({ data: { prefix, createdAt: T0 } })
    expect(await createProjectFor(ctx, { projectId: sig.projectId, name: 'Mug' })).toEqual({ ok: true, projectId: sig.projectId })
    expect(await db.assetCleanup.count()).toBe(0)

    vi.setSystemTime(at(3 * HOUR))
    expect(await cleanupAssets()).toEqual({ cleaned: 0, failed: 0 })
    await expect(fakeCloudinary.getAsset(originalPublicId(ctx.workspaceId, sig.projectId))).resolves.toBeTruthy()
  })

  it('PR-10 a row younger than 2 h is not touched; older rows are', async () => {
    await db.assetCleanup.createMany({
      data: [
        { prefix: 'admuvo/w/young/', createdAt: at(-2 * HOUR + MIN) },
        { prefix: 'admuvo/w/old/', createdAt: at(-2 * HOUR - MIN) },
      ],
    })
    expect(await cleanupAssets()).toEqual({ cleaned: 1, failed: 0 })
    expect(prefixCalls()).toEqual(['admuvo/w/old/'])
    expect(await db.assetCleanup.findMany({ select: { prefix: true, attempts: true } })).toEqual([
      { prefix: 'admuvo/w/young/', attempts: 0 },
    ])
  })

  it('PR-10 the cleanup loop stops once its time budget (about 60 s) is spent', async () => {
    await db.assetCleanup.createMany({
      data: ['a', 'b', 'c'].map((k, i) => ({ prefix: `admuvo/w/${k}/`, createdAt: at(-3 * HOUR + i * MIN) })),
    })
    // Each Cloudinary call takes 25 s: after two calls (50 s) the third still starts, the fourth would not.
    const real = fakeCloudinary.deletePrefix.bind(fakeCloudinary)
    vi.spyOn(fakeCloudinary, 'deletePrefix').mockImplementation(async (prefix: string) => {
      vi.setSystemTime(new Date(Date.now() + 25_000))
      return real(prefix)
    })
    await db.assetCleanup.create({ data: { prefix: 'admuvo/w/d/', createdAt: at(-3 * HOUR + 3 * MIN) } })
    expect(await cleanupAssets()).toEqual({ cleaned: 3, failed: 0 })
    expect(await db.assetCleanup.findMany({ select: { prefix: true } })).toEqual([{ prefix: 'admuvo/w/d/' }])
  })
})
