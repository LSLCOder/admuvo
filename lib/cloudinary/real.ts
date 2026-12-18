import 'server-only'
import { v2 as cloudinary } from 'cloudinary'
import {
  ALLOWED_FORMATS,
  INCOMING_TRANSFORMATION,
  THUMBNAIL_TRANSFORMATION,
  AssetNotFound,
  type CloudinaryProvider,
} from '@/lib/cloudinary/provider'

const ADMIN = { timeout: 5000 }

function httpCode(e: unknown): number | undefined {
  const err = e as { http_code?: number; error?: { http_code?: number } } | undefined
  return err?.http_code ?? err?.error?.http_code
}

// Thin network adapter (excluded from coverage). The SDK reads CLOUDINARY_URL itself; the secret
// is never logged. A missing config fails on first use with a clear error.
function config() {
  const c = cloudinary.config()
  if (!c.cloud_name || !c.api_key || !c.api_secret) throw new Error('CLOUDINARY_URL is not set')
  return c as { cloud_name: string; api_key: string; api_secret: string }
}

export const realCloudinary: CloudinaryProvider = {
  signUpload({ publicId, assetFolder }) {
    const c = config()
    const timestamp = Math.floor(Date.now() / 1000)
    const signature = cloudinary.utils.api_sign_request(
      {
        asset_folder: assetFolder,
        public_id: publicId,
        allowed_formats: ALLOWED_FORMATS,
        transformation: INCOMING_TRANSFORMATION,
        overwrite: 'false',
        timestamp,
      },
      c.api_secret,
    )
    return {
      cloudName: c.cloud_name,
      apiKey: c.api_key,
      timestamp,
      signature,
      publicId,
      assetFolder,
      allowedFormats: ALLOWED_FORMATS,
      transformation: INCOMING_TRANSFORMATION,
      overwrite: 'false',
    }
  },
  async getAsset(publicId) {
    config()
    try {
      const r = await cloudinary.api.resource(publicId, ADMIN)
      return { publicId: r.public_id, format: r.format, bytes: r.bytes, width: r.width, height: r.height }
    } catch (e) {
      if (httpCode(e) === 404) throw new AssetNotFound()
      throw e
    }
  },
  async deleteAsset(publicId) {
    config()
    await cloudinary.api.delete_resources([publicId], ADMIN)
  },
  async deletePrefix(prefix) {
    config()
    await cloudinary.api.delete_resources_by_prefix(prefix, ADMIN)
    try {
      await cloudinary.api.delete_folder(prefix.replace(/\/$/, ''), ADMIN)
    } catch (e) {
      if (httpCode(e) !== 404) throw e
    }
  },
  thumbnailUrl(publicId) {
    // URL building needs only the cloud name, not the API secret.
    if (!cloudinary.config().cloud_name) throw new Error('CLOUDINARY_URL is not set')
    return cloudinary.url(publicId, { raw_transformation: THUMBNAIL_TRANSFORMATION, secure: true })
  },
}
