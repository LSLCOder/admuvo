import 'server-only'
import { v2 as cloudinary } from 'cloudinary'

type Metric = { used_percent?: unknown }

// Thin network adapter (excluded from coverage). The SDK reads CLOUDINARY_URL from the
// environment itself; we only check it is present so a missing config fails fast and the
// guard fails open. The Admin API usage response is untyped (`any`) in the SDK.
export async function fetchCloudinaryUsage(): Promise<{ usedPercent: number }> {
  if (!process.env.CLOUDINARY_URL) throw new Error('CLOUDINARY_URL is not set')
  const usage = await cloudinary.api.usage({ timeout: 3000 })

  // Credit-based plans report `credits.used_percent`.
  const credits = Number((usage?.credits as Metric | undefined)?.used_percent)
  if (Number.isFinite(credits)) return { usedPercent: credits }

  // Fallback for plans without a `credits` block: the highest used_percent of any metered
  // resource (transformations, storage, bandwidth, ...), the closest one to its limit.
  const percents = Object.values((usage ?? {}) as Record<string, unknown>)
    .map((v) => Number((v as Metric | null)?.used_percent))
    .filter((n) => Number.isFinite(n))
  if (percents.length === 0) throw new Error('Cloudinary usage response has no used_percent')
  return { usedPercent: Math.max(...percents) }
}
