import type { AuthContext } from './types'

/** Returns the row only if it belongs to the caller's workspace; otherwise null (callers answer not_found). */
export function scoped<T extends { workspaceId: string }>(ctx: AuthContext, row: T | null): T | null {
  if (!row || row.workspaceId !== ctx.workspaceId) return null
  return row
}
