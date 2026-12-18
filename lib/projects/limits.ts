import 'server-only'
import { env } from '@/lib/env'

const DEFAULT_UPLOADS_PER_USER_PER_DAY = 20

export function uploadLimit(): number {
  return env.UPLOADS_PER_USER_PER_DAY ? Number(env.UPLOADS_PER_USER_PER_DAY) : DEFAULT_UPLOADS_PER_USER_PER_DAY
}
