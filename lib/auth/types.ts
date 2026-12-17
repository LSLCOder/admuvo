export type Role = 'admin' | 'member'
export type WorkspaceKind = 'PERSONAL' | 'ORG'
export type AuthContext = {
  userId: string
  workspaceId: string
  workspaceKind: WorkspaceKind
  role: Role
}
