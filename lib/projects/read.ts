import 'server-only'
import type { AuthContext } from '@/lib/auth/types'
import { resolveActorNames } from '@/lib/auth/actor-names'
import { db } from '@/lib/db'
import { getCloudinary } from '@/lib/cloudinary'
import { THUMBNAIL_TRANSFORMATION } from '@/lib/cloudinary/provider'

export const PAGE_SIZE = 24

export type ProjectCard = {
  id: string
  name: string
  createdBy: string
  createdByName: string
  approved: boolean
  thumbnailUrl: string
  updatedAt: Date
}

/** The project in the active workspace, or null (unknown id and other workspaces look the same). */
export function getProject(ctx: AuthContext, projectId: string) {
  return db.project.findFirst({ where: { id: projectId, workspaceId: ctx.workspaceId } })
}

/** The approved version's image when there is one, else the original. */
export function thumbnailPublicId(
  p: { originalPublicId: string; approvedVersionId: string | null },
  approvedPublicId: string | null,
): string {
  return p.approvedVersionId && approvedPublicId ? approvedPublicId : p.originalPublicId
}

export async function listProjects(
  ctx: AuthContext,
  cursor?: string,
): Promise<{ items: ProjectCard[]; nextCursor: string | null }> {
  const rows = await db.project.findMany({
    where: { workspaceId: ctx.workspaceId },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  })
  const page = rows.slice(0, PAGE_SIZE)
  const names = await resolveActorNames(page.map((p) => p.createdBy))
  const cloudinary = getCloudinary()
  return {
    // Until chat-editing adds Version, there is no approved public id to look up (ruling).
    items: page.map((p) => ({
      id: p.id,
      name: p.name,
      createdBy: p.createdBy,
      createdByName: names.get(p.createdBy) ?? 'Unknown',
      approved: p.approvedVersionId !== null,
      thumbnailUrl: cloudinary.thumbnailUrl(thumbnailPublicId(p, null)),
      updatedAt: p.updatedAt,
    })),
    nextCursor: rows.length > PAGE_SIZE ? page[page.length - 1].id : null,
  }
}

/** A larger delivery URL for the project page: same signed-free URL shape as the thumbnail. */
export function projectImageUrl(publicId: string): string {
  return getCloudinary()
    .thumbnailUrl(publicId)
    .replace(THUMBNAIL_TRANSFORMATION, 'c_limit,w_1200,h_1200,f_auto,q_auto')
}
