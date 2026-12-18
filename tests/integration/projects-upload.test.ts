import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Imports are hoisted above plain statements, so set the flag in vi.hoisted (runs before any import
// that loads @/lib/env).
vi.hoisted(() => {
  process.env.ADMUVO_FAKE_PROVIDERS = '1'
})

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
vi.mock('next/server', () => ({ connection: async () => {} }))

import { auth } from '@clerk/nextjs/server'
import { db } from '@/lib/db'
import { fakeCloudinary } from '@/lib/cloudinary/fake'
import { createUploadSignatureFor } from '@/lib/projects/upload'
import { createUploadSignature } from '@/lib/projects/actions'
import { makeCtx, uid } from './helpers/projects'

const mockAuth = vi.mocked(auth) as unknown as ReturnType<typeof vi.fn>

beforeEach(() => {
  fakeCloudinary.reset()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('createUploadSignature', () => {
  it('PR-1 signature folder is admuvo/<ctx.workspaceId>/<new id> with fixed formats and c_limit', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const res = await createUploadSignatureFor(ctx)
    if (!res.ok) throw new Error('expected a signature')
    expect(res.projectId).toMatch(/^p[0-9a-f]{32}$/)
    expect(res.upload.assetFolder).toBe(`admuvo/${ctx.workspaceId}/${res.projectId}`)
    expect(res.upload.publicId).toBe(`admuvo/${ctx.workspaceId}/${res.projectId}/original`)
    expect(res.upload.allowedFormats).toBe('jpg,png,webp')
    expect(res.upload.transformation).toBe('c_limit,w_3000,h_3000')
    expect(res.upload.overwrite).toBe('false')
    // Proves the fake provider is in use.
    expect(res.upload.signature).toBe('fake-signature')
    expect(res.upload.cloudName).toBe('fake-cloud')
    // The client can pass nothing.
    expect(createUploadSignature.length).toBe(0)
  })

  it('PR-6 the 21st signature in one UTC day returns upload_limit', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    for (let i = 0; i < 20; i++) expect((await createUploadSignatureFor(ctx)).ok).toBe(true)
    expect(await createUploadSignatureFor(ctx)).toEqual({ ok: false, error: 'upload_limit' })
  })

  it('PR-6 25 concurrent requests give exactly 20 signatures', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    const results = await Promise.all(Array.from({ length: 25 }, () => createUploadSignatureFor(ctx)))
    expect(results.filter((r) => r.ok)).toHaveLength(20)
    expect(results.filter((r) => !r.ok && r.error === 'upload_limit')).toHaveLength(5)
    const ids = new Set(results.flatMap((r) => (r.ok ? [r.projectId] : [])))
    expect(ids.size).toBe(20)
  })

  it('PR-6 the limit resets at 00:00 UTC', async () => {
    const ctx = await makeCtx('PERSONAL', uid())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2031-03-04T23:59:59.000Z'))
    for (let i = 0; i < 20; i++) expect((await createUploadSignatureFor(ctx)).ok).toBe(true)
    expect(await createUploadSignatureFor(ctx)).toEqual({ ok: false, error: 'upload_limit' })
    vi.setSystemTime(new Date('2031-03-05T00:00:00.000Z'))
    expect((await createUploadSignatureFor(ctx)).ok).toBe(true)
  })

  it('PR-6 limit is per user, not per workspace', async () => {
    const orgId = `org_${uid('x')}`
    const a = await makeCtx('ORG', uid('a'), orgId)
    const b = await makeCtx('ORG', uid('b'), orgId)
    expect(a.workspaceId).toBe(b.workspaceId)
    for (let i = 0; i < 20; i++) expect((await createUploadSignatureFor(a)).ok).toBe(true)
    expect(await createUploadSignatureFor(a)).toEqual({ ok: false, error: 'upload_limit' })
    expect((await createUploadSignatureFor(b)).ok).toBe(true)
  })

  it('PR-13 signed out: createUploadSignature returns unauthorized and writes no UploadCount', async () => {
    mockAuth.mockResolvedValue({ userId: null })
    const before = await db.uploadCount.count()
    expect(await createUploadSignature()).toEqual({ ok: false, error: 'unauthorized' })
    expect(await db.uploadCount.count()).toBe(before)
  })
})
