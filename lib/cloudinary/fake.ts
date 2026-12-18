import {
  ALLOWED_FORMATS,
  INCOMING_TRANSFORMATION,
  THUMBNAIL_TRANSFORMATION,
  AssetNotFound,
  type AssetInfo,
  type CloudinaryProvider,
} from '@/lib/cloudinary/provider'

type FailableMethod = 'getAsset' | 'deletePrefix' | 'deleteAsset'

const assets = new Map<string, AssetInfo>()
const failures = new Map<FailableMethod, Error>()
const calls: { method: string; arg: unknown }[] = []

function maybeFail(method: FailableMethod) {
  const error = failures.get(method)
  if (error) {
    failures.delete(method)
    throw error
  }
}

export const fakeCloudinary: CloudinaryProvider & {
  seed(asset: AssetInfo): void
  reset(): void
  failNext(method: FailableMethod, error?: Error): void
  calls: { method: string; arg: unknown }[]
} = {
  calls,
  seed(asset) {
    assets.set(asset.publicId, asset)
  },
  reset() {
    assets.clear()
    failures.clear()
    calls.length = 0
  },
  failNext(method, error = new Error('fake failure')) {
    failures.set(method, error)
  },
  signUpload({ folder, publicId }) {
    return {
      cloudName: 'fake-cloud',
      apiKey: 'fake-key',
      timestamp: Math.floor(Date.now() / 1000),
      signature: 'fake-signature',
      folder,
      publicId,
      allowedFormats: ALLOWED_FORMATS,
      transformation: INCOMING_TRANSFORMATION,
    }
  },
  async getAsset(publicId) {
    calls.push({ method: 'getAsset', arg: publicId })
    maybeFail('getAsset')
    const asset = assets.get(publicId)
    if (!asset) throw new AssetNotFound()
    return asset
  },
  async deleteAsset(publicId) {
    calls.push({ method: 'deleteAsset', arg: publicId })
    maybeFail('deleteAsset')
    assets.delete(publicId)
  },
  async deletePrefix(prefix) {
    calls.push({ method: 'deletePrefix', arg: prefix })
    maybeFail('deletePrefix')
    for (const id of [...assets.keys()]) if (id.startsWith(prefix)) assets.delete(id)
  },
  thumbnailUrl(publicId) {
    return `https://fake.cloudinary.test/${THUMBNAIL_TRANSFORMATION}/${publicId}`
  },
}
