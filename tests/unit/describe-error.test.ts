import { describe, expect, it } from 'vitest'
import { describeError } from '@/lib/cloudinary/describe-error'

describe('describeError', () => {
  it('PR-10 an Error gives "Name: message"', () => {
    expect(describeError(new Error('boom'))).toBe('Error: boom')
    expect(describeError(new TypeError('bad'))).toBe('TypeError: bad')
  })
  it("PR-10 the Cloudinary SDK's plain objects give their message and http code", () => {
    expect(describeError({ error: { message: 'Resource not found', http_code: 404 } })).toBe(
      'Cloudinary 404: Resource not found',
    )
    expect(describeError({ message: 'Rate limited', http_code: 420 })).toBe('Cloudinary 420: Rate limited')
    expect(describeError({ error: { message: 'Timeout' } })).toBe('Cloudinary: Timeout')
    expect(describeError({ http_code: 500 })).toBe('Cloudinary 500')
  })
  it('PR-10 anything else is String(e), never "[object Object]" for a Cloudinary object', () => {
    expect(describeError('plain')).toBe('plain')
    expect(describeError(null)).toBe('null')
    expect(describeError(undefined)).toBe('undefined')
    expect(describeError({ foo: 1 })).toBe('[object Object]')
  })
  it('PR-10 is capped at 500 chars', () => {
    expect(describeError(new Error('x'.repeat(600)))).toHaveLength(500)
    expect(describeError({ message: 'y'.repeat(600) })).toHaveLength(500)
  })
})
