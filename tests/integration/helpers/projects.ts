import { randomUUID } from 'node:crypto'
import { db } from '@/lib/db'
import type { AuthContext } from '@/lib/auth/types'
import { originalPublicId } from '@/lib/projects/rules'
import { fakeCloudinary } from '@/lib/cloudinary/fake'

export { makeCtx, uid } from './credits'

type ProjectOverrides = Partial<{
  id: string
  name: string
  createdBy: string
  width: number
  height: number
  format: string
  bytes: number
}>

/** Inserts a Project row directly and seeds the matching fake Cloudinary asset. */
export async function makeProject(ctx: AuthContext, o: ProjectOverrides = {}) {
  const id = o.id ?? `p${randomUUID().replaceAll('-', '')}`
  const publicId = originalPublicId(ctx.workspaceId, id)
  const width = o.width ?? 1200
  const height = o.height ?? 800
  const format = o.format ?? 'jpg'
  const bytes = o.bytes ?? 200_000
  fakeCloudinary.seed({ publicId, format, bytes, width, height })
  return db.project.create({
    data: {
      id,
      workspaceId: ctx.workspaceId,
      createdBy: o.createdBy ?? ctx.userId,
      name: o.name ?? 'Test product',
      originalPublicId: publicId,
      width,
      height,
      format,
      bytes,
    },
  })
}
