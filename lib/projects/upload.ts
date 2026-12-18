import 'server-only'
import { randomUUID } from 'node:crypto'
import type { AuthContext } from '@/lib/auth/types'
import { db } from '@/lib/db'
import { qualifiedTable } from '@/lib/db-tables'
import { now } from '@/lib/credits/clock'
import { getCloudinary } from '@/lib/cloudinary'
import type { SignedUpload } from '@/lib/cloudinary/provider'
import { uploadLimit } from '@/lib/projects/limits'
import { cleanupPrefix, originalPublicId, projectFolder } from '@/lib/projects/rules'

export type SignatureResult =
  | { ok: true; projectId: string; upload: SignedUpload }
  | { ok: false; error: 'upload_limit' | 'unauthorized' }

/**
 * Takes one upload slot for the user's current UTC day, atomically: the insert-or-increment only
 * happens while count < limit, so concurrent requests cannot pass the limit. True when a slot was taken.
 */
export async function takeUploadSlot(clerkUserId: string, limit: number): Promise<boolean> {
  const t = qualifiedTable('UploadCount')
  const day = now().toISOString().slice(0, 10) // UTC date
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO ${t} ("clerkUserId", "day", "count")
    VALUES (${clerkUserId}, ${day}::date, 1)
    ON CONFLICT ("clerkUserId", "day") DO UPDATE SET "count" = ${t}."count" + 1
    WHERE ${t}."count" < ${limit}
    RETURNING "count"`
  return rows.length > 0
}

/**
 * Server-decided id and folder: nothing here comes from the client. A pending AssetCleanup row is written
 * for the new prefix first; createProject removes it, so an upload that never becomes a project is deleted
 * by the cron once the row is older than 2 h (the signature lives 1 h).
 */
export async function createUploadSignatureFor(ctx: AuthContext): Promise<SignatureResult> {
  if (!(await takeUploadSlot(ctx.userId, uploadLimit()))) return { ok: false, error: 'upload_limit' }
  const projectId = `p${randomUUID().replaceAll('-', '')}`
  await db.assetCleanup.create({ data: { prefix: cleanupPrefix(ctx.workspaceId, projectId), createdAt: now() } })
  const upload = getCloudinary().signUpload({
    publicId: originalPublicId(ctx.workspaceId, projectId),
    assetFolder: projectFolder(ctx.workspaceId, projectId),
  })
  return { ok: true, projectId, upload }
}
