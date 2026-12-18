import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.ADMUVO_FAKE_PROVIDERS = '1'
})

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))

import { db } from '@/lib/db'
import { fakeCloudinary } from '@/lib/cloudinary/fake'
import { cleanupAssets } from '@/lib/projects/cleanup'
import { deleteProjectFor, renameProjectFor } from '@/lib/projects/manage'
import { cleanupPrefix } from '@/lib/projects/rules'
import { resetDb } from '../setup/db'
import { makeCtx, makeProject, uid } from './helpers/projects'

beforeEach(async () => {
  await resetDb()
  fakeCloudinary.reset()
})

const asMember = async (userId: string, orgId: string) => ({ ...(await makeCtx('ORG', userId, orgId)), role: 'member' as const })
const prefixCalls = () => fakeCloudinary.calls.filter((c) => c.method === 'deletePrefix')

describe('PR-8 cross-workspace', () => {
  it('PR-8 a member of org A cannot rename or delete a project of org B or of a personal workspace', async () => {
    const a = await asMember(uid(), 'org_a')
    const b = await makeCtx('ORG', uid(), 'org_b')
    const personal = await makeCtx('PERSONAL', uid())
    for (const target of [await makeProject(b), await makeProject(personal)]) {
      expect(await renameProjectFor(a, { projectId: target.id, name: 'Hacked' })).toEqual({ ok: false, error: 'not_found' })
      expect(await deleteProjectFor(a, { projectId: target.id })).toEqual({ ok: false, error: 'not_found' })
      expect(await db.project.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({ name: target.name })
    }
    expect(prefixCalls()).toHaveLength(0)
  })
})

describe('PR-9 delete permission', () => {
  it("PR-9 admin deletes any project; member deletes own; member deleting another's gets forbidden and nothing changes", async () => {
    const orgId = 'org_perm'
    const admin = await makeCtx('ORG', uid(), orgId)
    const member = await asMember(uid(), orgId)
    const byMember = await makeProject(member)
    const byAdmin = await makeProject(admin)
    expect(await deleteProjectFor(member, { projectId: byAdmin.id })).toEqual({ ok: false, error: 'forbidden' })
    expect(await db.project.count({ where: { id: byAdmin.id } })).toBe(1)
    expect(prefixCalls()).toHaveLength(0)
    expect(await deleteProjectFor(member, { projectId: byMember.id })).toEqual({ ok: true })
    expect(await deleteProjectFor(admin, { projectId: byAdmin.id })).toEqual({ ok: true })
    const another = await makeProject(member)
    expect(await deleteProjectFor(admin, { projectId: another.id })).toEqual({ ok: true })
    expect(await db.project.count()).toBe(0)
  })
})

describe('PR-10 delete and cleanup', () => {
  it('PR-10 delete removes the row and calls deletePrefix with admuvo/<ws>/<id>/', async () => {
    const ctx = await makeCtx('ORG', uid())
    const p = await makeProject(ctx)
    expect(await deleteProjectFor(ctx, { projectId: p.id })).toEqual({ ok: true })
    expect(await db.project.count({ where: { id: p.id } })).toBe(0)
    expect(prefixCalls()).toEqual([{ method: 'deletePrefix', arg: `admuvo/${ctx.workspaceId}/${p.id}/` }])
    expect(await db.assetCleanup.count()).toBe(0)
  })

  it('PR-10 when deletePrefix fails an AssetCleanup row is written and cleanupAssets retries it', async () => {
    const ctx = await makeCtx('ORG', uid())
    const p = await makeProject(ctx)
    fakeCloudinary.failNext('deletePrefix', new Error('boom'))
    expect(await deleteProjectFor(ctx, { projectId: p.id })).toEqual({ ok: true })
    expect(await db.project.count({ where: { id: p.id } })).toBe(0)
    const prefix = cleanupPrefix(ctx.workspaceId, p.id)
    const row = await db.assetCleanup.findUniqueOrThrow({ where: { prefix } })
    expect(row.lastError).toBe('Error: boom')
    expect(await cleanupAssets()).toEqual({ cleaned: 1, failed: 0 })
    expect(await db.assetCleanup.count()).toBe(0)
  })

  it('PR-10 receipts and credit entries for the project remain', async () => {
    const ctx = await makeCtx('ORG', uid())
    const p = await makeProject(ctx)
    const r = await db.receipt.create({
      data: { workspaceId: ctx.workspaceId, actorUserId: ctx.userId, idempotencyKey: 'k', action: 'CONCEPT', cost: 1, projectId: p.id },
    })
    await deleteProjectFor(ctx, { projectId: p.id })
    expect(await db.receipt.findUnique({ where: { id: r.id } })).toMatchObject({ projectId: p.id })
  })

  it('cleanup stops after 5 attempts and keeps lastError', async () => {
    const ctx = await makeCtx('ORG', uid())
    const p = await makeProject(ctx)
    fakeCloudinary.failNext('deletePrefix', new Error('down 0'))
    await deleteProjectFor(ctx, { projectId: p.id })
    const prefix = cleanupPrefix(ctx.workspaceId, p.id)
    for (let i = 1; i <= 7; i++) {
      fakeCloudinary.failNext('deletePrefix', new Error(`down ${i}`))
      await cleanupAssets()
    }
    const row = await db.assetCleanup.findUniqueOrThrow({ where: { prefix } })
    expect(row.attempts).toBe(5)
    expect(row.lastError).toBe('Error: down 5')
    expect(await cleanupAssets()).toEqual({ cleaned: 0, failed: 0 })
  })
})

describe('PR-11 rename', () => {
  it('PR-11 rename trims and accepts 1-80 chars; empty or 81 is rejected', async () => {
    const ctx = await makeCtx('ORG', uid())
    const p = await makeProject(ctx, { name: 'Old' })
    expect(await renameProjectFor(ctx, { projectId: p.id, name: '  New name  ' })).toEqual({ ok: true, name: 'New name' })
    expect(await renameProjectFor(ctx, { projectId: p.id, name: 'x'.repeat(80) })).toMatchObject({ ok: true })
    for (const name of ['', '   ', 'x'.repeat(81)]) {
      expect(await renameProjectFor(ctx, { projectId: p.id, name })).toEqual({ ok: false, error: 'invalid_name' })
    }
    expect((await db.project.findUniqueOrThrow({ where: { id: p.id } })).name).toBe('x'.repeat(80))
    expect(await renameProjectFor(ctx, { projectId: 'pnope', name: 'a' })).toEqual({ ok: false, error: 'not_found' })
  })
})
