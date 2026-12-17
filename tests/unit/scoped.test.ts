import { describe, expect, it } from 'vitest'
import { inWorkspace } from '@/lib/auth/scoped'

describe('inWorkspace', () => {
  it('WS-7 inWorkspace always overrides workspaceId from ctx', () => {
    const where = inWorkspace({ workspaceId: 'ws_a' }, { id: 'p1', workspaceId: 'ws_attacker' })
    expect(where).toEqual({ id: 'p1', workspaceId: 'ws_a' })
    expect(inWorkspace({ workspaceId: 'ws_a' }, { id: 'p2' })).toEqual({ id: 'p2', workspaceId: 'ws_a' })
  })
})
