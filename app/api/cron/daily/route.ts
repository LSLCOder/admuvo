import { timingSafeEqual } from 'node:crypto'
import { env } from '@/lib/env'
import { sweepStuck } from '@/lib/credits/sweep'
import { cleanupAssets } from '@/lib/projects/cleanup'

// Route segment config: up to 5 minutes per run (asset cleanup stops starting new work after ~60 s).
export const maxDuration = 300

// Daily Vercel Cron job (vercel.json). Reading request.headers makes this a request-time handler
// (never prerendered under Cache Components). Never log the secret or the Authorization header.

function authorized(request: Request): boolean {
  // Read the header first, always: it is what keeps the handler out of build-time prerendering,
  // even when CRON_SECRET is unset during the build.
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  const secret = env.CRON_SECRET
  if (!secret) return false // fail closed when not configured
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function GET(request: Request): Promise<Response> {
  if (!authorized(request)) return Response.json({ error: 'unauthorized' }, { status: 401 })
  const swept = await sweepStuck()
  let cleaned = 0
  try {
    cleaned = (await cleanupAssets()).cleaned
  } catch {
    // Never let asset cleanup fail the cron; the rows stay and are retried tomorrow.
  }
  return Response.json({ swept, cleaned })
}
