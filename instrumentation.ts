export async function register() {
  // Validate required env vars once at server start (WS-11).
  if (process.env.NEXT_RUNTIME === 'nodejs') await import('./lib/env')
}
