// Pure: no server-only import, so it is unit-tested without mocks.

type CloudinaryErrorShape = { message?: unknown; http_code?: unknown; error?: { message?: unknown; http_code?: unknown } }

/**
 * Readable, short description of a failure: `Name: message` for an Error, `Cloudinary <code>: message`
 * for the SDK's plain rejection objects, else `String(e)`. Never more than 500 chars. Cloudinary errors
 * carry no secrets in their name/message.
 */
export function describeError(e: unknown): string {
  return describe(e).slice(0, 500)
}

function describe(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`
  if (e && typeof e === 'object') {
    const o = e as CloudinaryErrorShape
    const message = o.error?.message ?? o.message
    const code = o.error?.http_code ?? o.http_code
    if (typeof message === 'string' || typeof code === 'number') {
      const head = typeof code === 'number' ? `Cloudinary ${code}` : 'Cloudinary'
      return typeof message === 'string' ? `${head}: ${message}` : head
    }
  }
  return String(e)
}
