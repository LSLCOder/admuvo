import 'server-only'
import { getAuthContext } from '@/lib/auth/context'
import { Unauthorized } from '@/lib/auth/errors'
import type { AuthContext } from '@/lib/auth/types'

/** Route Handler wrapper: signed-out -> 401 JSON (never a redirect). `params` is the awaited route params. */
export function withAuth(
  handler: (req: Request, ctx: AuthContext, params: unknown) => Promise<Response>,
) {
  return async (req: Request, routeCtx: { params?: Promise<unknown> }): Promise<Response> => {
    try {
      const ctx = await getAuthContext()
      const params = routeCtx?.params ? await routeCtx.params : undefined
      return await handler(req, ctx, params)
    } catch (e) {
      if (e instanceof Unauthorized) return Response.json({ error: 'unauthorized' }, { status: 401 })
      throw e
    }
  }
}
