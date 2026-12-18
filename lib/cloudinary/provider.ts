export type AssetInfo = { publicId: string; format: string; bytes: number; width: number; height: number }
export type SignedUpload = {
  cloudName: string
  apiKey: string
  timestamp: number
  signature: string
  folder: string
  publicId: string
  allowedFormats: string
  transformation: string
}

export class AssetNotFound extends Error {
  constructor(message = 'Asset not found') {
    super(message)
    this.name = 'AssetNotFound'
  }
}

export const ALLOWED_FORMATS = 'jpg,png,webp'
export const INCOMING_TRANSFORMATION = 'c_limit,w_3000,h_3000'
export const THUMBNAIL_TRANSFORMATION = 'c_fill,w_400,h_400,f_auto,q_auto'

export interface CloudinaryProvider {
  signUpload(p: { folder: string; publicId: string }): SignedUpload
  /** Throws AssetNotFound, or another error when Cloudinary is unreachable. */
  getAsset(publicId: string): Promise<AssetInfo>
  deleteAsset(publicId: string): Promise<void>
  /** Deletes the resources under the prefix, then the folder. */
  deletePrefix(prefix: string): Promise<void>
  thumbnailUrl(publicId: string): string
}
