import 'server-only'
import { cache } from 'react'
import { connection } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { db } from '@/lib/db'
import { Prisma } from '@/lib/generated/prisma/client'
import { Unauthorized } from './errors'
import { mapRole } from './policy'
import type { AuthContext, WorkspaceKind } from './types'

type WorkspaceKey =
  | { kind: 'PERSONAL'; clerkUserId: string }
  | { kind: 'ORG'; clerkOrgId: string }

export async function ensureWorkspace(key: WorkspaceKey): Promise<{ id: string; kind: WorkspaceKind }> {
  const where = key.kind === 'PERSONAL' ? { clerkUserId: key.clerkUserId } : { clerkOrgId: key.clerkOrgId }
  try {
    return await db.workspace.upsert({
      where,
      create: { kind: key.kind, ...where },
      update: {},
      select: { id: true, kind: true },
    })
  } catch (e) {
    // Concurrent first sign-in: another request created the row between check and insert.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return await db.workspace.findUniqueOrThrow({ where, select: { id: true, kind: true } })
    }
    throw e
  }
}

/** Uncached; exported for tests. Each call re-reads Clerk's auth(). */
export async function resolveAuthContext(): Promise<AuthContext> {
  const { userId, orgId, orgRole } = await auth()
  if (!userId) throw new Unauthorized()
  const ws = orgId
    ? await ensureWorkspace({ kind: 'ORG', clerkOrgId: orgId })
    : await ensureWorkspace({ kind: 'PERSONAL', clerkUserId: userId })
  return { userId, workspaceId: ws.id, workspaceKind: ws.kind, role: mapRole({ orgId, orgRole }) }
}

/** Per-request memoized (React cache, never module scope). */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  await connection() // per-request data: never prerender (Prisma uses crypto.randomUUID)
  return resolveAuthContext()
})
