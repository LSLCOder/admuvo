import 'server-only'
import { z } from 'zod'
import type { AuthContext } from '@/lib/auth/types'
import { db } from '@/lib/db'
import { Prisma } from '@/lib/generated/prisma/client'
import { getCloudinary } from '@/lib/cloudinary'
import { AssetNotFound } from '@/lib/cloudinary/provider'
import { describeError, recordCleanup } from '@/lib/projects/cleanup'
import { projectIdSchema } from '@/lib/projects/input'
import {
  checkUpload,
  cleanupPrefix,
  normalizeProjectName,
  originalPublicId,
  type UploadRejection,
} from '@/lib/projects/rules'

export type CreateResult =
  | { ok: true; projectId: string }
  | { ok: false; error: 'unauthorized' | 'invalid_input' | 'not_found' | UploadRejection | 'unavailable' }

const inputSchema = z.object({
  projectId: projectIdSchema,
  name: z.string().transform((s, ctx) => {
    const name = normalizeProjectName(s)
    if (name === null) {
      ctx.addIssue({ code: 'custom', message: 'invalid name' })
      return z.NEVER
    }
    return name
  }),
})

/** Existing project for this id inside the active workspace only. */
function findInWorkspace(ctx: AuthContext, id: string) {
  return db.project.findFirst({ where: { id, workspaceId: ctx.workspaceId }, select: { id: true } })
}

/**
 * Best-effort delete of a rejected upload; if Cloudinary fails, leave a row for the cleanup cron. Already
 * gone counts as deleted. Never throws: the caller always returns the rejection.
 */
async function discardAsset(ctx: AuthContext, projectId: string) {
  try {
    await getCloudinary().deleteAsset(originalPublicId(ctx.workspaceId, projectId))
  } catch (e) {
    if (e instanceof AssetNotFound) return
    await recordCleanup(cleanupPrefix(ctx.workspaceId, projectId), e)
  }
}

/** The upload is now owned by a project: drop its pending cleanup row (written at signature time). */
const clearPending = (ctx: AuthContext, projectId: string) =>
  db.assetCleanup.deleteMany({ where: { prefix: cleanupPrefix(ctx.workspaceId, projectId) } })

export async function createProjectFor(
  ctx: AuthContext,
  input: { projectId: string; name: string },
): Promise<CreateResult> {
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'invalid_input' }
  const { projectId, name } = parsed.data

  // Replay (double click, retry): the same workspace gets the existing project back.
  if (await findInWorkspace(ctx, projectId)) {
    await clearPending(ctx, projectId)
    return { ok: true, projectId }
  }
  // The id exists in another workspace: look identical to an unknown id.
  if (await db.project.findUnique({ where: { id: projectId }, select: { id: true } })) {
    return { ok: false, error: 'not_found' }
  }

  let asset
  try {
    asset = await getCloudinary().getAsset(originalPublicId(ctx.workspaceId, projectId))
  } catch (e) {
    // Not found: nothing to delete (also the case for an id signed for another workspace).
    if (e instanceof AssetNotFound) return { ok: false, error: 'not_found' }
    // Admin API down: keep the asset so a retry can succeed.
    console.error('[projects] getAsset failed', describeError(e))
    return { ok: false, error: 'unavailable' }
  }

  const rejection = checkUpload(asset)
  if (rejection) {
    await discardAsset(ctx, projectId)
    return { ok: false, error: rejection }
  }

  try {
    // One transaction: the project exists exactly when its pending cleanup row is gone.
    await db.$transaction([
      db.project.create({
        data: {
          id: projectId,
          workspaceId: ctx.workspaceId,
          createdBy: ctx.userId,
          name,
          originalPublicId: originalPublicId(ctx.workspaceId, projectId),
          width: asset.width,
          height: asset.height,
          format: asset.format,
          bytes: asset.bytes,
        },
      }),
      clearPending(ctx, projectId),
    ])
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      // Concurrent double click: the winner's row is the result; never delete the asset.
      if (await findInWorkspace(ctx, projectId)) return { ok: true, projectId }
      return { ok: false, error: 'not_found' }
    }
    throw e
  }
  return { ok: true, projectId }
}
