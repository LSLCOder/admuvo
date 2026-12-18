import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.ADMUVO_FAKE_PROVIDERS = '1'
})

vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn() }))
vi.mock('@/lib/auth/actor-names', () => ({
  resolveActorNames: vi.fn(async (ids: Array<string | null>) => new Map(ids.filter(Boolean).map((i) => [i as string, `Name ${i}`]))),
}))

import { db } from '@/lib/db'
import { fakeCloudinary } from '@/lib/cloudinary/fake'
import { getProject, listProjects } from '@/lib/projects/read'
import { resetDb } from '../setup/db'
import { makeCtx, makeProject, uid } from './helpers/projects'

beforeEach(async () => {
  await resetDb()
  fakeCloudinary.reset()
})

describe('listProjects', () => {
  it("PR-7 list shows only the active workspace's projects, newest updated first", async () => {
    const ctx = await makeCtx('ORG', uid())
    const other = await makeCtx('ORG', uid())
    const a = await makeProject(ctx, { name: 'A' })
    const b = await makeProject(ctx, { name: 'B' })
    await makeProject(other, { name: 'Other' })
    await db.project.update({ where: { id: a.id }, data: { name: 'A2' } }) // a is now the newest
    const { items, nextCursor } = await listProjects(ctx)
    expect(items.map((i) => i.id)).toEqual([a.id, b.id])
    expect(nextCursor).toBeNull()
    expect(items[0]).toMatchObject({ name: 'A2', createdByName: `Name ${ctx.userId}`, approved: false })
    expect(items[0].thumbnailUrl).toBe(`https://fake.cloudinary.test/c_fill,w_400,h_400,f_auto,q_auto/${a.originalPublicId}`)
  })

  it('PR-7 24 per page and the cursor returns the next page without overlap', async () => {
    const ctx = await makeCtx('ORG', uid())
    for (let i = 0; i < 30; i++) await makeProject(ctx, { name: `P${i}` })
    const page1 = await listProjects(ctx)
    expect(page1.items).toHaveLength(24)
    expect(page1.nextCursor).toBe(page1.items[23].id)
    const page2 = await listProjects(ctx, page1.nextCursor!)
    expect(page2.items).toHaveLength(6)
    expect(page2.nextCursor).toBeNull()
    const all = new Set([...page1.items, ...page2.items].map((i) => i.id))
    expect(all.size).toBe(30)
  })
})

describe('getProject', () => {
  it("PR-8 getProject is null for an unknown id and for another workspace's project", async () => {
    const ctx = await makeCtx('ORG', uid())
    const other = await makeCtx('ORG', uid())
    const mine = await makeProject(ctx)
    const theirs = await makeProject(other)
    expect((await getProject(ctx, mine.id))?.id).toBe(mine.id)
    expect(await getProject(ctx, theirs.id)).toBeNull()
    expect(await getProject(ctx, 'pdoesnotexist')).toBeNull()
  })
})
