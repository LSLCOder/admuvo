import { describe, expect, it } from 'vitest'
import { can, mapRole, type Action } from '@/lib/auth/policy'

describe('mapRole', () => {
  it.each([
    [{ orgId: null, orgRole: null }, 'admin'],
    [{ orgId: undefined, orgRole: undefined }, 'admin'],
    [{ orgId: 'org_1', orgRole: 'org:admin' }, 'admin'],
    [{ orgId: 'org_1', orgRole: 'org:member' }, 'member'],
    [{ orgId: 'org_1', orgRole: 'org:billing_manager' }, 'member'],
    [{ orgId: 'org_1', orgRole: undefined }, 'member'],
    [{ orgId: 'org_1', orgRole: null }, 'member'],
  ] as const)('WS-5 mapRole(%o) -> %s', (input, role) => {
    expect(mapRole(input)).toBe(role)
  })
})

const admin = { userId: 'u1', role: 'admin' as const }
const member = { userId: 'u2', role: 'member' as const }

describe('can', () => {
  it.each([
    ['project.create', admin],
    ['project.create', member],
    ['project.view', admin],
    ['project.view', member],
    ['project.edit', admin],
    ['project.edit', member],
    ['credits.viewLog', admin],
    ['credits.viewLog', member],
  ] as const)('WS-6 %s allowed for %o', (action, ctx) => {
    expect(can(ctx, action)).toBe(true)
  })

  it('WS-6 team.manage admin only', () => {
    expect(can(admin, 'team.manage')).toBe(true)
    expect(can(member, 'team.manage')).toBe(false)
  })

  it('WS-6 admin deletes any project', () => {
    expect(can(admin, 'project.delete', { createdBy: 'u9' })).toBe(true)
    expect(can(admin, 'project.delete')).toBe(true)
  })

  it('WS-6 member deletes own only', () => {
    expect(can(member, 'project.delete', { createdBy: 'u2' })).toBe(true)
    expect(can(member, 'project.delete', { createdBy: 'u9' })).toBe(false)
    expect(can(member, 'project.delete')).toBe(false)
    expect(can(member, 'project.delete', {})).toBe(false)
  })

  it('WS-6 unknown action is denied', () => {
    expect(can(admin, 'nope' as Action)).toBe(false)
  })
})
