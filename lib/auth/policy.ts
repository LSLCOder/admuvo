import type { AuthContext, Role } from './types'

export type Action =
  | 'project.create'
  | 'project.view'
  | 'project.edit'
  | 'project.delete'
  | 'team.manage'
  | 'credits.viewLog'

/** Personal workspace (no org) -> admin. Org: only `org:admin` is admin; anything else is least-privilege member. */
export function mapRole(input: {
  orgId: string | null | undefined
  orgRole: string | null | undefined
}): Role {
  if (!input.orgId) return 'admin'
  return input.orgRole === 'org:admin' ? 'admin' : 'member'
}

export function can(
  ctx: Pick<AuthContext, 'userId' | 'role'>,
  action: Action,
  resource?: { createdBy?: string },
): boolean {
  switch (action) {
    case 'project.create':
    case 'project.view':
    case 'project.edit':
    case 'credits.viewLog':
      return true
    case 'project.delete':
      return ctx.role === 'admin' || resource?.createdBy === ctx.userId
    case 'team.manage':
      return ctx.role === 'admin'
    default: {
      const _exhaustive: never = action
      void _exhaustive
      return false
    }
  }
}
