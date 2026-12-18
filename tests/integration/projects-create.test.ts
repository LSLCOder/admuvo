import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Imports are hoisted above plain statements, so set the flag in vi.hoisted (runs before any import
// that loads @/lib/env).
vi.hoisted(() => {
  process.env.ADMUVO_FAKE_PROVIDERS = '1'
})

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
vi.mock('next/server', () => ({ connection: async () => {} }))
vi.mock('@/lib/credits/reserve', () => ({ reserve: vi.fn() }))

import { randomUUID } from 'node:crypto'
import { db } from '@/lib/db'
import { getCloudinary } from '@/lib/cloudinary'
import { fakeCloudinary } from '@/lib/cloudinary/fake'
import { AssetNotFound } from '@/lib/cloudinary/provider'
import { reserve } from '@/lib/credits/reserve'
import { createProjectFor } from '@/lib/projects/create'
import { createUploadSignatureFor } from '@/lib/projects/upload'
import { cleanupPrefix, originalPublicId } from '@/lib/projects/rules'
import { makeCtx, makeProject, uid } from './helpers/projects'

const newId = () => `p${randomUUID().replaceAll('-', '')}`

function seed(ctx: { workspaceId: string }, id: string, o: Partial<{ format: string; bytes: number; width: number; height: number }> = {}) {
  fakeCloudinary.seed({
    publicId: originalPublicId(ctx.workspaceId, id),
    format: o.format ?? 'jpg',
    bytes: o.bytes ?? 200_000,
    width: o.width ?? 1200,
    height: o.height ?? 800,
  })
}

beforeEach(() => {
  fakeCloudinary.reset()
  vi.mocked(reserve).mockClear()
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('createProjectFor', () => {
  it('uses the fake provider', () => {
    expect(getCloudinary()).toBe(fakeCloudinary)
  })

  it('PR-2 missing asset fails with not_found and creates no row', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    expect(await createProjectFor(ctx, { projectId: id, name: 'Mug' })).toEqual({ ok: false, error: 'not_found' })
    expect(await db.project.findUnique({ where: { id } })).toBeNull()
  })

  it('PR-2 an id signed for another workspace fails, creates no row and does not delete that asset', async () => {
    const a = await makeCtx('PERSONAL', uid('a'))
    const b = await makeCtx('PERSONAL', uid('b'))
    const id = newId()
    seed(a, id)
    expect(await createProjectFor(b, { projectId: id, name: 'Mug' })).toEqual({ ok: false, error: 'not_found' })
    expect(await db.project.findUnique({ where: { id } })).toBeNull()
    expect(fakeCloudinary.calls.filter((c) => c.method === 'deleteAsset' || c.method === 'deletePrefix')).toEqual([])
    // A's asset is still there.
    await expect(fakeCloudinary.getAsset(originalPublicId(a.workspaceId, id))).resolves.toBeTruthy()
  })

  it('invalid input (bad id shape, empty or long name) is invalid_input', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const bad = { ok: false, error: 'invalid_input' }
    expect(await createProjectFor(ctx, { projectId: '../x', name: 'Mug' })).toEqual(bad)
    expect(await createProjectFor(ctx, { projectId: newId(), name: '   ' })).toEqual(bad)
    expect(await createProjectFor(ctx, { projectId: newId(), name: 'x'.repeat(81) })).toEqual(bad)
  })

  it.each([
    ['GIF', { format: 'gif' }, 'format'],
    ['10485761 bytes', { bytes: 10485761 }, 'too_large'],
    ['600x400', { width: 600, height: 400 }, 'too_small'],
  ] as const)('PR-3 %s is rejected with its reason, the asset is deleted, no row', async (_n, o, reason) => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    seed(ctx, id, o)
    expect(await createProjectFor(ctx, { projectId: id, name: 'Mug' })).toEqual({ ok: false, error: reason })
    expect(await db.project.findUnique({ where: { id } })).toBeNull()
    await expect(fakeCloudinary.getAsset(originalPublicId(ctx.workspaceId, id))).rejects.toThrow()
  })

  it('PR-3 a rejected asset whose delete fails leaves an AssetCleanup row for the prefix', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    seed(ctx, id, { format: 'gif' })
    fakeCloudinary.failNext('deleteAsset')
    expect(await createProjectFor(ctx, { projectId: id, name: 'Mug' })).toEqual({ ok: false, error: 'format' })
    const row = await db.assetCleanup.findUnique({ where: { prefix: cleanupPrefix(ctx.workspaceId, id) } })
    expect(row).not.toBeNull()
  })

  it('stored row uses the asset real metadata, not client values; name trimmed', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    seed(ctx, id, { format: 'png', bytes: 345_678, width: 2000, height: 1500 })
    const res = await createProjectFor(ctx, { projectId: id, name: '  Blue mug  ' })
    expect(res).toEqual({ ok: true, projectId: id })
    const row = await db.project.findUniqueOrThrow({ where: { id } })
    expect(row).toMatchObject({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      name: 'Blue mug',
      originalPublicId: originalPublicId(ctx.workspaceId, id),
      format: 'png',
      bytes: 345_678,
      width: 2000,
      height: 1500,
    })
  })

  it('replay in the same workspace returns the existing project; another workspace gets not_found', async () => {
    const a = await makeCtx('PERSONAL', uid('a'))
    const b = await makeCtx('PERSONAL', uid('b'))
    const p = await makeProject(a)
    expect(await createProjectFor(a, { projectId: p.id, name: 'Other' })).toEqual({ ok: true, projectId: p.id })
    expect(await createProjectFor(b, { projectId: p.id, name: 'Other' })).toEqual({ ok: false, error: 'not_found' })
    expect((await db.project.findUniqueOrThrow({ where: { id: p.id } })).name).toBe(p.name)
  })

  it('PR-5 two concurrent createProject calls with one projectId create one project and both return it', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    seed(ctx, id)
    const results = await Promise.all([
      createProjectFor(ctx, { projectId: id, name: 'Mug' }),
      createProjectFor(ctx, { projectId: id, name: 'Mug' }),
    ])
    expect(results).toEqual([
      { ok: true, projectId: id },
      { ok: true, projectId: id },
    ])
    expect(await db.project.count({ where: { id } })).toBe(1)
    expect(fakeCloudinary.calls.filter((c) => c.method === 'deleteAsset')).toEqual([])
    await expect(fakeCloudinary.getAsset(originalPublicId(ctx.workspaceId, id))).resolves.toBeTruthy()
  })

  it('PR-3 a rejected asset already gone (AssetNotFound on delete) counts as deleted: no cleanup row', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    seed(ctx, id, { format: 'gif' })
    fakeCloudinary.failNext('deleteAsset', new AssetNotFound())
    expect(await createProjectFor(ctx, { projectId: id, name: 'Mug' })).toEqual({ ok: false, error: 'format' })
    expect(await db.assetCleanup.findUnique({ where: { prefix: cleanupPrefix(ctx.workspaceId, id) } })).toBeNull()
  })

  it('PR-3 a rejected asset whose delete fails with a Cloudinary object stores a readable lastError', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    seed(ctx, id, { format: 'gif' })
    fakeCloudinary.failNext('deleteAsset', { message: 'Server error', http_code: 500 } as unknown as Error)
    expect(await createProjectFor(ctx, { projectId: id, name: 'Mug' })).toEqual({ ok: false, error: 'format' })
    const row = await db.assetCleanup.findUniqueOrThrow({ where: { prefix: cleanupPrefix(ctx.workspaceId, id) } })
    expect(row.lastError).toBe('Cloudinary 500: Server error')
  })

  it('PR-3 if the cleanup row cannot be written, it is logged and the rejection is still returned', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    seed(ctx, id, { format: 'gif' })
    fakeCloudinary.failNext('deleteAsset')
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(db.assetCleanup, 'upsert').mockRejectedValueOnce(new Error('db down'))
    expect(await createProjectFor(ctx, { projectId: id, name: 'Mug' })).toEqual({ ok: false, error: 'format' })
    expect(err).toHaveBeenCalledWith('[projects] cleanup row write failed', 'Error: db down')
  })

  it('Admin API unreachable returns unavailable, logs name/message and keeps the asset', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const id = newId()
    seed(ctx, id)
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    fakeCloudinary.failNext('getAsset', new Error('ECONNRESET'))
    expect(await createProjectFor(ctx, { projectId: id, name: 'Mug' })).toEqual({ ok: false, error: 'unavailable' })
    expect(err).toHaveBeenCalledWith('[projects] getAsset failed', 'Error: ECONNRESET')
    expect(await db.project.findUnique({ where: { id } })).toBeNull()
    expect(fakeCloudinary.calls.filter((c) => c.method === 'deleteAsset')).toEqual([])
    // Retry succeeds.
    expect(await createProjectFor(ctx, { projectId: id, name: 'Mug' })).toEqual({ ok: true, projectId: id })
  })

  it('PR-12 upload signature and createProject never call reserve()', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const sig = await createUploadSignatureFor(ctx)
    if (!sig.ok) throw new Error('expected a signature')
    seed(ctx, sig.projectId)
    expect(await createProjectFor(ctx, { projectId: sig.projectId, name: 'Mug' })).toEqual({
      ok: true,
      projectId: sig.projectId,
    })
    expect(reserve).toHaveBeenCalledTimes(0)
  })
})
