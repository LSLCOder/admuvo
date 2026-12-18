import { beforeEach, describe, expect, it, vi } from 'vitest'

// Imports are hoisted above plain statements, so set the flag in vi.hoisted (runs before any import
// that loads @/lib/env).
vi.hoisted(() => {
  process.env.ADMUVO_FAKE_PROVIDERS = '1'
})

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
vi.mock('next/server', () => ({ connection: async () => {} }))

import { auth } from '@clerk/nextjs/server'
import { db } from '@/lib/db'
import { getCloudinary } from '@/lib/cloudinary'
import { fakeCloudinary } from '@/lib/cloudinary/fake'
import { createProject, createUploadSignature, deleteProject, renameProject } from '@/lib/projects/actions'
import { resetDb } from '../setup/db'
import { makeCtx, makeProject, uid } from './helpers/projects'

const mockAuth = vi.mocked(auth) as unknown as ReturnType<typeof vi.fn>

beforeEach(async () => {
  await resetDb()
  fakeCloudinary.reset()
  mockAuth.mockReset()
  mockAuth.mockResolvedValue({ userId: null })
})

async function snapshot() {
  return {
    projects: await db.project.findMany({ orderBy: { id: 'asc' } }),
    uploadCounts: await db.uploadCount.findMany({ orderBy: { clerkUserId: 'asc' } }),
    cleanups: await db.assetCleanup.findMany({ orderBy: { prefix: 'asc' } }),
  }
}

describe('PR-13 signed out', () => {
  it('uses the fake provider', () => {
    expect(getCloudinary()).toBe(fakeCloudinary)
  })

  it.each([
    ['createUploadSignature', () => createUploadSignature()],
    ['createProject', (id: string) => createProject({ projectId: id, name: 'Hacked' })],
    ['renameProject', (id: string) => renameProject({ projectId: id, name: 'Hacked' })],
    ['deleteProject', (id: string) => deleteProject({ projectId: id })],
  ] as const)('PR-13 %s returns unauthorized and changes nothing', async (_name, run) => {
    // A real project with its (fake) asset, so any write or delete would be visible.
    const ctx = await makeCtx('PERSONAL', uid())
    const p = await makeProject(ctx)
    const before = await snapshot()
    expect(await run(p.id)).toEqual({ ok: false, error: 'unauthorized' })
    expect(await snapshot()).toEqual(before)
    expect(fakeCloudinary.calls.filter((c) => c.method !== 'getAsset')).toEqual([])
  })
})
