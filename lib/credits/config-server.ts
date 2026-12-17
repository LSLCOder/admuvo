import 'server-only'
import { env } from '@/lib/env'
import { creditsConfigFrom } from '@/lib/credits/config'

export const creditsConfig = creditsConfigFrom(env)
