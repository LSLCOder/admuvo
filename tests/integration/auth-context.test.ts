import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))

import { auth } from '@clerk/nextjs/server'
import { db } from '@/lib/db'
import { resolveAuthContext, ensureWorkspace } from '@/lib/auth/context'
import { Unauthorized } from '@/lib/auth/errors'
import { scoped } from '@/lib/auth/scoped'
import { resetDb } from '../setup/db'

const mockAuth = vi.mocked(auth) as unknown as ReturnType<typeof vi.fn>

beforeEach(async () => {
  await resetDb()
  mockAuth.mockReset()
})

describe('getAuthContext', () => {
  it('WS-2 signed out throws Unauthorized and writes nothing', async () => {
    mockAuth.mockResolvedValue({ userId: null })
    await expect(resolveAuthContext()).rejects.toBeInstanceOf(Unauthorized)
    expect(await db.workspace.count()).toBe(0)
  })

  it('WS-3 10 concurrent first calls create exactly one PERSONAL workspace', async () => {
    mockAuth.mockResolvedValue({ userId: 'user_new', orgId: null })
    const results = await Promise.all(Array.from({ length: 10 }, () => resolveAuthContext()))
    expect(new Set(results.map((r) => r.workspaceId)).size).toBe(1)
    expect(await db.workspace.count({ where: { clerkUserId: 'user_new' } })).toBe(1)
    expect(results[0]).toMatchObject({ workspaceKind: 'PERSONAL', role: 'admin' })
  })

  it('WS-4 active org resolves the ORG workspace once (concurrently); personal after switching back', async () => {
    mockAuth.mockResolvedValue({ userId: 'user_1', orgId: 'org_1', orgRole: 'org:admin' })
    const orgResults = await Promise.all(Array.from({ length: 10 }, () => resolveAuthContext()))
    expect(new Set(orgResults.map((r) => r.workspaceId)).size).toBe(1)
    expect(orgResults[0]).toMatchObject({ workspaceKind: 'ORG', role: 'admin' })
    expect(await db.workspace.count({ where: { clerkOrgId: 'org_1' } })).toBe(1)

    mockAuth.mockResolvedValue({ userId: 'user_1', orgId: null })
    const personal = await resolveAuthContext()
    expect(personal.workspaceKind).toBe('PERSONAL')
    expect(personal.workspaceId).not.toBe(orgResults[0].workspaceId)
  })

  it('WS-4 two calls with different mocked orgId give different workspaces', async () => {
    mockAuth.mockResolvedValue({ userId: 'user_1', orgId: 'org_a', orgRole: 'org:admin' })
    const a = await resolveAuthContext()
    mockAuth.mockResolvedValue({ userId: 'user_1', orgId: 'org_b', orgRole: 'org:admin' })
    const b = await resolveAuthContext()
    expect(a.workspaceId).not.toBe(b.workspaceId)
  })

  it('WS-4 org:member gets role member', async () => {
    mockAuth.mockResolvedValue({ userId: 'user_2', orgId: 'org_2', orgRole: 'org:member' })
    expect(await resolveAuthContext()).toMatchObject({ workspaceKind: 'ORG', role: 'member' })
  })
})

describe('scoped', () => {
  it('WS-7 scoped() hides rows from another workspace', async () => {
    const A = await ensureWorkspace({ kind: 'PERSONAL', clerkUserId: 'user_a' })
    const B = await ensureWorkspace({ kind: 'PERSONAL', clerkUserId: 'user_b' })
    const ctxA = { userId: 'user_a', workspaceId: A.id, workspaceKind: A.kind, role: 'admin' as const }
    const ctxB = { userId: 'user_b', workspaceId: B.id, workspaceKind: B.kind, role: 'admin' as const }
    expect(scoped(ctxB, { id: 'r1', workspaceId: A.id })).toBeNull()
    expect(scoped(ctxA, { id: 'r1', workspaceId: A.id })).toEqual({ id: 'r1', workspaceId: A.id })
    expect(scoped(ctxA, null)).toBeNull()
  })
})
