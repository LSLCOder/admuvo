import { describe, it, expect, beforeEach, vi } from 'vitest'
import { fakeCloudinary } from '@/lib/cloudinary/fake'
import { AssetNotFound } from '@/lib/cloudinary/provider'

const asset = { publicId: 'admuvo/w/p/original', format: 'jpg', bytes: 1000, width: 800, height: 800 }

describe('fake cloudinary provider', () => {
  beforeEach(() => fakeCloudinary.reset())

  it('PR-3 getAsset of an unseeded id throws AssetNotFound', async () => {
    await expect(fakeCloudinary.getAsset('nope')).rejects.toBeInstanceOf(AssetNotFound)
  })
  it('PR-3 getAsset returns a seeded asset and records the call', async () => {
    fakeCloudinary.seed(asset)
    await expect(fakeCloudinary.getAsset(asset.publicId)).resolves.toEqual(asset)
    expect(fakeCloudinary.calls).toEqual([{ method: 'getAsset', arg: asset.publicId }])
  })
  it('PR-3 failNext throws once then recovers', async () => {
    fakeCloudinary.seed(asset)
    fakeCloudinary.failNext('getAsset')
    await expect(fakeCloudinary.getAsset(asset.publicId)).rejects.toThrow('fake failure')
    await expect(fakeCloudinary.getAsset(asset.publicId)).resolves.toEqual(asset)
  })
  it('PR-3 failNext uses the given error', async () => {
    const err = new Error('boom')
    fakeCloudinary.failNext('deleteAsset', err)
    await expect(fakeCloudinary.deleteAsset('x')).rejects.toBe(err)
    await expect(fakeCloudinary.deleteAsset('x')).resolves.toBeUndefined()
  })
  it('PR-8 deleteAsset removes the asset', async () => {
    fakeCloudinary.seed(asset)
    await fakeCloudinary.deleteAsset(asset.publicId)
    await expect(fakeCloudinary.getAsset(asset.publicId)).rejects.toBeInstanceOf(AssetNotFound)
  })
  it('PR-8 deletePrefix removes only assets under the prefix', async () => {
    const other = { ...asset, publicId: 'admuvo/w/q/original' }
    fakeCloudinary.seed(asset)
    fakeCloudinary.seed(other)
    await fakeCloudinary.deletePrefix('admuvo/w/p/')
    await expect(fakeCloudinary.getAsset(asset.publicId)).rejects.toBeInstanceOf(AssetNotFound)
    await expect(fakeCloudinary.getAsset(other.publicId)).resolves.toEqual(other)
  })
  it('PR-8 failNext deletePrefix throws once', async () => {
    fakeCloudinary.failNext('deletePrefix')
    await expect(fakeCloudinary.deletePrefix('a/')).rejects.toThrow('fake failure')
    await expect(fakeCloudinary.deletePrefix('a/')).resolves.toBeUndefined()
  })
  it('PR-2 signUpload echoes folder/publicId with fixed formats and transformation', () => {
    const signed = fakeCloudinary.signUpload({ publicId: 'admuvo/w/p/original', assetFolder: 'admuvo/w/p' })
    expect(signed).toMatchObject({
      cloudName: 'fake-cloud',
      apiKey: 'fake-key',
      signature: 'fake-signature',
      publicId: 'admuvo/w/p/original',
      assetFolder: 'admuvo/w/p',
      overwrite: 'false',
      allowedFormats: 'jpg,png,webp',
      transformation: 'c_limit,w_3000,h_3000',
    })
    expect(typeof signed.timestamp).toBe('number')
  })
  it('PR-7 imageUrl uses the fixed transformation for each size', () => {
    expect(fakeCloudinary.imageUrl('a/b', 'thumb')).toBe(
      'https://fake.cloudinary.test/c_fill,w_400,h_400,f_auto,q_auto/a/b',
    )
    expect(fakeCloudinary.imageUrl('a/b', 'page')).toBe(
      'https://fake.cloudinary.test/c_limit,w_1200,h_1200,f_auto,q_auto/a/b',
    )
  })
  it('PR-3 fake state lives on globalThis and is shared across module instances', async () => {
    vi.resetModules()
    const other = await import('@/lib/cloudinary/fake')
    expect(other.fakeCloudinary).not.toBe(fakeCloudinary)
    fakeCloudinary.seed(asset)
    await expect(other.fakeCloudinary.getAsset(asset.publicId)).resolves.toEqual(asset)
  })
  it('reset clears calls and assets', async () => {
    fakeCloudinary.seed(asset)
    await fakeCloudinary.getAsset(asset.publicId)
    fakeCloudinary.reset()
    expect(fakeCloudinary.calls).toEqual([])
    await expect(fakeCloudinary.getAsset(asset.publicId)).rejects.toBeInstanceOf(AssetNotFound)
  })
})
