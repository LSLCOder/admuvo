import { describe, it, expect } from 'vitest'
import {
  UPLOAD_RULES,
  UPLOAD_MESSAGES,
  checkUpload,
  normalizeProjectName,
  nameFromFileName,
  projectFolder,
  originalPublicId,
  cleanupPrefix,
} from '@/lib/projects/rules'

const ok = { format: 'jpg', bytes: 1000, width: 800, height: 800 }

describe('projects rules', () => {
  it('PR-4 checkUpload rejects a GIF with the format message', () => {
    const r = checkUpload({ ...ok, format: 'gif' })
    expect(r).toBe('format')
    expect(UPLOAD_MESSAGES[r!]).toBe('Use a JPG, PNG or WebP image.')
  })
  it('PR-4 rejects 10485761 bytes as too_large', () => {
    const r = checkUpload({ ...ok, bytes: 10485761 })
    expect(r).toBe('too_large')
    expect(UPLOAD_MESSAGES.too_large).toBe('The file is over 10 MB.')
  })
  it('PR-4 rejects 800x511 as too_small', () => {
    const r = checkUpload({ ...ok, width: 800, height: 511 })
    expect(r).toBe('too_small')
    expect(UPLOAD_MESSAGES.too_small).toBe(
      'The image is too small: the short side must be at least 512 px (very wide or tall images are scaled down to 3000 px first).',
    )
  })
  it('PR-4 checks the short side after the incoming 3000 px limit', () => {
    // 6000x600 is stored as 3000x300.
    expect(checkUpload({ ...ok, width: 6000, height: 600 })).toBe('too_small')
    expect(checkUpload({ ...ok, width: 600, height: 6000 })).toBe('too_small')
    expect(checkUpload({ ...ok, width: 3000, height: 512 })).toBeNull()
    // 6000x1100 is stored as 3000x550.
    expect(checkUpload({ ...ok, width: 6000, height: 1100 })).toBeNull()
    expect(checkUpload({ ...ok, width: 1100, height: 6000 })).toBeNull()
    // Exactly at the edge: 6000x1024 -> 3000x512.
    expect(checkUpload({ ...ok, width: 6000, height: 1024 })).toBeNull()
    expect(checkUpload({ ...ok, width: 6000, height: 1023 })).toBe('too_small')
  })
  it('PR-4 accepts jpeg 512x512 at exactly 10485760 bytes', () => {
    expect(checkUpload({ format: 'jpeg', bytes: 10485760, width: 512, height: 512 })).toBeNull()
  })
  it('PR-4 compares format case-insensitively and accepts png and webp', () => {
    expect(checkUpload({ ...ok, format: 'PNG' })).toBeNull()
    expect(checkUpload({ ...ok, format: 'WebP' })).toBeNull()
  })
  it('PR-4 checks the narrow side when width is the short one', () => {
    expect(checkUpload({ ...ok, width: 511, height: 900 })).toBe('too_small')
  })
  it('PR-4 fails closed on non-finite sizes', () => {
    expect(checkUpload({ ...ok, width: NaN })).toBe('too_small')
    expect(checkUpload({ ...ok, height: undefined as unknown as number })).toBe('too_small')
    expect(checkUpload({ ...ok, bytes: NaN })).toBe('too_large')
    expect(checkUpload({ ...ok, bytes: undefined as unknown as number })).toBe('too_large')
    expect(checkUpload({ ...ok, format: 'gif', width: NaN })).toBe('format')
  })
  it('PR-4 exposes the rule constants', () => {
    expect(UPLOAD_RULES).toEqual({
      formats: ['jpg', 'png', 'webp'],
      maxBytes: 10485760,
      minShortSide: 512,
      maxLongSide: 3000,
    })
  })

  it('PR-1 normalizeProjectName trims, rejects empty and over 80', () => {
    expect(normalizeProjectName('  ')).toBeNull()
    expect(normalizeProjectName('a'.repeat(81))).toBeNull()
    expect(normalizeProjectName('a'.repeat(80))).toBe('a'.repeat(80))
    expect(normalizeProjectName('  Red shoe  ')).toBe('Red shoe')
  })
  it('PR-1 nameFromFileName derives a readable name', () => {
    expect(nameFromFileName('red_shoe-final.PNG')).toBe('red shoe final')
    expect(nameFromFileName('.png')).toBe('Untitled project')
    expect(nameFromFileName('plain')).toBe('plain')
    expect(nameFromFileName('a'.repeat(100) + '.jpg')).toBe('a'.repeat(80))
    expect(nameFromFileName('my.product.photo.jpg')).toBe('my.product.photo')
  })

  it('PR-3 builds folder, public id and cleanup prefix on the server pattern', () => {
    expect(projectFolder('ws1', 'p1')).toBe('admuvo/ws1/p1')
    expect(originalPublicId('ws1', 'p1')).toBe('admuvo/ws1/p1/original')
    expect(cleanupPrefix('ws1', 'p1')).toBe('admuvo/ws1/p1/')
  })
})
