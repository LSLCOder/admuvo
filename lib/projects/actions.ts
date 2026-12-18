'use server'

import { redirect, unstable_rethrow } from 'next/navigation'
import { getAuthContext } from '@/lib/auth/context'
import { Unauthorized } from '@/lib/auth/errors'
import { createProjectFor, type CreateResult } from '@/lib/projects/create'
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

/** On success redirects to the new project; otherwise returns the failure. */
export async function createProject(input: {
  projectId: string
  name: string
}): Promise<Extract<CreateResult, { ok: false }>> {
  let result: CreateResult
  try {
    const ctx = await getAuthContext()
    result = await createProjectFor(ctx, input)
  } catch (e) {
    unstable_rethrow(e)
    if (e instanceof Unauthorized) return { ok: false, error: 'unauthorized' }
    throw e
  }
  if (result.ok) redirect(`/app/projects/${result.projectId}`) // outside try/catch: it throws
  return result
}
