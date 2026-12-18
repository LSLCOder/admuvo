import { UPLOAD_RULES } from '@/lib/projects/rules'

export type AssetInfo = { publicId: string; format: string; bytes: number; width: number; height: number }
export type SignedUpload = {
  cloudName: string
  apiKey: string
  timestamp: number
  signature: string
  /** Full public id, e.g. admuvo/<workspace>/<project>/original. */
  publicId: string
  assetFolder: string
  allowedFormats: string
  transformation: string
  /** Signed as the string 'false' so a reused signature cannot replace an asset. */
  overwrite: 'false'
}

export class AssetNotFound extends Error {
  constructor(message = 'Asset not found') {
    super(message)
    this.name = 'AssetNotFound'
  }
}

export const ALLOWED_FORMATS = 'jpg,png,webp'
export const INCOMING_TRANSFORMATION = `c_limit,w_${UPLOAD_RULES.maxLongSide},h_${UPLOAD_RULES.maxLongSide}`
export const THUMBNAIL_TRANSFORMATION = 'c_fill,w_400,h_400,f_auto,q_auto'

export interface CloudinaryProvider {
  signUpload(p: { publicId: string; assetFolder: string }): SignedUpload
  /** Throws AssetNotFound, or another error when Cloudinary is unreachable. */
  getAsset(publicId: string): Promise<AssetInfo>
  deleteAsset(publicId: string): Promise<void>
  /** Deletes the resources under the prefix, then the folder. */
  deletePrefix(prefix: string): Promise<void>
  thumbnailUrl(publicId: string): string
}
