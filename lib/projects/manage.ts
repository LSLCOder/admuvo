import 'server-only'
import type { AuthContext } from '@/lib/auth/types'
import { can } from '@/lib/auth/policy'
import { db } from '@/lib/db'
import { getCloudinary } from '@/lib/cloudinary'
import { recordCleanup } from '@/lib/projects/cleanup'
import { projectIdSchema } from '@/lib/projects/input'
import { cleanupPrefix, normalizeProjectName } from '@/lib/projects/rules'

export type RenameResult = { ok: true; name: string } | { ok: false; error: 'not_found' | 'invalid_name' }
export type DeleteResult = { ok: true } | { ok: false; error: 'not_found' | 'forbidden' }

export async function renameProjectFor(
  ctx: AuthContext,
  input: { projectId: string; name: string },
): Promise<RenameResult> {
  const name = typeof input?.name === 'string' ? normalizeProjectName(input.name) : null
  if (name === null) return { ok: false, error: 'invalid_name' }
  const id = projectIdSchema.safeParse(input?.projectId)
  if (!id.success) return { ok: false, error: 'not_found' }
  const { count } = await db.project.updateMany({
    where: { id: id.data, workspaceId: ctx.workspaceId },
    data: { name },
  })
  return count === 0 ? { ok: false, error: 'not_found' } : { ok: true, name }
}

export async function deleteProjectFor(ctx: AuthContext, input: { projectId: string }): Promise<DeleteResult> {
  const id = projectIdSchema.safeParse(input?.projectId)
  if (!id.success) return { ok: false, error: 'not_found' }
  const project = await db.project.findFirst({
    where: { id: id.data, workspaceId: ctx.workspaceId },
    select: { id: true, createdBy: true },
  })
  if (!project) return { ok: false, error: 'not_found' }
  if (!can(ctx, 'project.delete', { createdBy: project.createdBy })) return { ok: false, error: 'forbidden' }

  const { count } = await db.project.deleteMany({ where: { id: project.id, workspaceId: ctx.workspaceId } })
  if (count === 0) return { ok: false, error: 'not_found' } // lost a race with another delete

  // The project is gone either way; a Cloudinary failure only leaves a row for the cron to retry
  // (and if even that write fails, it is logged: the delete still succeeded).
  const prefix = cleanupPrefix(ctx.workspaceId, project.id)
  try {
    await getCloudinary().deletePrefix(prefix)
  } catch (e) {
    await recordCleanup(prefix, e)
  }
  return { ok: true }
}
