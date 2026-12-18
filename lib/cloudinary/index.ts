import 'server-only'
import { env } from '@/lib/env'
import { fakeCloudinary } from '@/lib/cloudinary/fake'
import { realCloudinary } from '@/lib/cloudinary/real'
import type { CloudinaryProvider } from '@/lib/cloudinary/provider'

export function getCloudinary(): CloudinaryProvider {
  return env.ADMUVO_FAKE_PROVIDERS === '1' ? fakeCloudinary : realCloudinary
}
