// Pure upload rules: no server-only import, used by the browser check and the server re-check.
export const UPLOAD_RULES = {
  formats: ['jpg', 'png', 'webp'],
  maxBytes: 10485760,
  minShortSide: 512,
  maxLongSide: 3000,
} as const

export type UploadCheck = { format: string; bytes: number; width: number; height: number }
export type UploadRejection = 'format' | 'too_large' | 'too_small'

export const UPLOAD_MESSAGES: Record<UploadRejection, string> = {
  format: 'Use a JPG, PNG or WebP image.',
  too_large: 'The file is over 10 MB.',
  too_small:
    'The image is too small: the short side must be at least 512 px (very wide or tall images are scaled down to 3000 px first).',
}

export function checkUpload(c: UploadCheck): UploadRejection | null {
  const lower = c.format.toLowerCase()
  const format = lower === 'jpeg' ? 'jpg' : lower
  if (!(UPLOAD_RULES.formats as readonly string[]).includes(format)) return 'format'
  // Fail closed: NaN/undefined/Infinity sizes are rejected, never accepted.
  if (!Number.isFinite(c.bytes) || c.bytes > UPLOAD_RULES.maxBytes) return 'too_large'
  if (!Number.isFinite(c.width) || !Number.isFinite(c.height)) return 'too_small'
  if (storedShortSide(c.width, c.height) < UPLOAD_RULES.minShortSide) return 'too_small'
  return null
}

/** The short side after the incoming `c_limit` to 3000 px, so the browser and the server agree. */
function storedShortSide(width: number, height: number): number {
  const min = Math.min(width, height)
  const max = Math.max(width, height)
  return max > UPLOAD_RULES.maxLongSide ? (min * UPLOAD_RULES.maxLongSide) / max : min
}

const MAX_NAME = 80

export function normalizeProjectName(raw: string): string | null {
  const name = raw.trim()
  return name.length === 0 || name.length > MAX_NAME ? null : name
}

export function nameFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]*$/, '')
  const name = base.replace(/[_-]+/g, ' ').trim().slice(0, MAX_NAME).trim()
  return name || 'Untitled project'
}

export const projectFolder = (workspaceId: string, projectId: string) =>
  `admuvo/${workspaceId}/${projectId}`
export const originalPublicId = (workspaceId: string, projectId: string) =>
  `${projectFolder(workspaceId, projectId)}/original`
export const cleanupPrefix = (workspaceId: string, projectId: string) =>
  `${projectFolder(workspaceId, projectId)}/`
