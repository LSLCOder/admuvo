'use server'

import { unstable_rethrow } from 'next/navigation'
import { getAuthContext } from '@/lib/auth/context'
import { Unauthorized } from '@/lib/auth/errors'
import { createUploadSignatureFor, type SignatureResult } from '@/lib/projects/upload'

/** Takes no client arguments: workspace, folder and id are all decided on the server. */
export async function createUploadSignature(): Promise<SignatureResult> {
  try {
    const ctx = await getAuthContext()
    return await createUploadSignatureFor(ctx)
  } catch (e) {
    unstable_rethrow(e)
    if (e instanceof Unauthorized) return { ok: false, error: 'unauthorized' }
    throw e
  }
}
